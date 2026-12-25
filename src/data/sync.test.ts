import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { addPiece, bringBack, clearEverything, deleteOutfit, deletePiece, letGo, logWear, removeEntry, saveOutfit, setSnap, updatePiece } from './actions';
import { exportBackup, readBackup, restoreBackup } from './backup';
import { db, getSettings, saveSettings } from './db';
import { changes, forgetAccount, joinAccount, leaveAccount, sync, type Change, type Server } from './sync';
import type { Photo } from './types';
import { clearSample, loadSample } from '../lib/sample';

/** The same rules as the push function in supabase/migrations. */
function account() {
  const rows = new Map<string, Change & { seq: number }>();
  const photos = new Map<string, Photo>();
  let seq = 0;
  let calls = 0;
  /** Set to make requests fail: before they reach the server, or after it has done the work. */
  const net = { fail: () => undefined as 'before' | 'after' | undefined };
  const through = async <T>(job: () => T) => {
    calls++;
    const f = net.fail();
    if (f === 'before') throw new TypeError('offline');
    const out = structuredClone(job());
    if (f === 'after') throw new TypeError('offline');
    return out;
  };
  const server: Server = {
    pull: (after) => through(() => [...rows.values()].filter((r) => r.seq > after).sort((a, b) => a.seq - b.seq).slice(0, 500)),
    push: (list) => through(() => {
      const refused: Change[] = [];
      for (const { base, ...c } of JSON.parse(JSON.stringify(list)) as (Change & { base?: number })[]) {
        const now = rows.get(`${c.kind}:${c.id}`);
        if (now && now.edited !== base) refused.push(now);
        else rows.set(`${c.kind}:${c.id}`, { ...c, seq: ++seq });
      }
      return { refused, seq };
    }),
    putPhoto: (p) => through(() => { photos.set(p.id, p); }),
    getPhoto: (id) => through(() => photos.get(id)),
    dropPhotos: (ids) => through(() => { for (const id of ids) photos.delete(id); }),
  };
  return { server, rows, photos, net, get calls() { return calls; }, live: (kind: string) => [...rows.values()].filter((r) => r.kind === kind && r.body) };
}

/** Devices take turns with the one test database: each one's tables are put away while another is in use. */
const shelf = new Map<string, unknown[][]>();
let current = '';
async function on(name: string) {
  if (name === current) return;
  shelf.set(current, await Promise.all(db.tables.map((t) => t.toArray())));
  const next = shelf.get(name);
  for (const [i, t] of db.tables.entries()) { await t.clear(); if (next) await t.bulkAdd(next[i] as never); }
  current = name;
}
const photo = (n = 1) => ({ type: 'image/png', data: new Uint8Array([137, 80, 78, 71, n]).buffer });
const names = async () => (await db.pieces.toArray()).map((p) => p.name).sort();
/** What the person would see, without anything a device keeps to itself. */
const seen = async () => {
  const out: Record<string, unknown> = { photos: (await db.photos.toCollection().primaryKeys()).sort(), snaps: (await db.snaps.toCollection().primaryKeys()).sort() };
  for (const t of ['pieces', 'outfits', 'entries', 'loads', 'trips']) out[t] = JSON.parse(JSON.stringify((await db.table(t).toArray()).sort((a, b) => (a.id < b.id ? -1 : 1))));
  return out;
};
let a: ReturnType<typeof account>;
const pass = () => sync(a.server);
async function pair() {
  await on('phone'); await joinAccount('me', 'me@example.test'); await pass();
  await on('laptop'); await joinAccount('me', 'me@example.test'); await pass();
}

beforeEach(async () => { shelf.clear(); current = 'phone'; await Promise.all(db.tables.map((t) => t.clear())); a = account(); });

test('a wardrobe reaches another device, photos and all', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops', colour: 'White' }, [photo(1), photo(2)]);
  await saveOutfit({ name: 'Plain', pieceIds: [tee] });
  await logWear('2026-12-24', { pieceIds: [tee] });
  await saveSettings({ name: 'Ada', currency: 'GBP', theme: 'dark' });
  const before = await seen();
  await pair();
  expect(await seen()).toEqual(before);
  expect(await getSettings()).toMatchObject({ name: 'Ada', currency: 'GBP', theme: 'system' });
  expect(a.photos.size).toBe(2);
  expect(await changes()).toEqual([]);
});

test('a pass with nothing to do changes nothing and asks once', async () => {
  await addPiece({ name: 'Tee', category: 'Tops' }, [photo()]);
  await pair();
  const { calls } = a;
  await pass();
  expect(a.calls - calls).toBe(1);
  await sync(a.server, { onlyIfChanged: true });
  expect(a.calls - calls).toBe(1);
});

test('two wardrobes join when both devices already had one', async () => {
  await addPiece({ name: 'Phone tee', category: 'Tops' });
  await on('laptop');
  await saveSettings({ categories: ['Hats', 'Tops'] });
  await addPiece({ name: 'Laptop hat', category: 'Hats' }, [photo()]);
  await on('phone');
  await saveSettings({ name: 'Ada' });
  await pair();
  expect(await names()).toEqual(['Laptop hat', 'Phone tee']);
  expect(await getSettings()).toMatchObject({ name: 'Ada', categories: ['Outerwear', 'Tops', 'Bottoms', 'Dresses', 'Shoes', 'Accessories', 'Hats'] });
  await on('phone'); await pass();
  expect(await names()).toEqual(['Laptop hat', 'Phone tee']);
  expect((await getSettings()).categories).toContain('Hats');
});

test('the later edit wins on both devices', async () => {
  const id = await addPiece({ name: 'Tee', category: 'Tops' });
  await pair();
  await on('phone'); await updatePiece(id, { name: 'From phone' });
  await new Promise((r) => setTimeout(r, 5));
  await on('laptop'); await updatePiece(id, { name: 'From laptop' }); await pass();
  await on('phone'); await pass();
  expect(await names()).toEqual(['From laptop']);
  await updatePiece(id, { name: 'Phone again' }); await pass();
  await on('laptop'); await pass();
  expect(await names()).toEqual(['Phone again']);
});

test('a device whose clock is behind can still make changes', async () => {
  const id = await addPiece({ name: 'Tee', category: 'Tops' });
  await pair();
  await updatePiece(id, { name: 'New name' });
  await db.pieces.update(id, { updatedAt: 1000 });
  await pass();
  await on('phone'); await pass();
  expect(await names()).toEqual(['New name']);
});

test('deleting reaches the other device and clears its photos', async () => {
  const id = await addPiece({ name: 'Tee', category: 'Tops' }, [photo()]);
  await pair();
  await on('phone'); await deletePiece(id); await pass();
  expect(a.photos.size).toBe(0);
  await on('laptop'); await pass();
  expect(await names()).toEqual([]);
  expect(await db.photos.count()).toBe(0);
});

test('an edit beats a deletion, whichever syncs first, and keeps its photo', async () => {
  for (const first of ['phone', 'laptop']) {
    shelf.clear(); current = 'phone'; await Promise.all(db.tables.map((t) => t.clear())); a = account();
    const id = await addPiece({ name: 'Tee', category: 'Tops' }, [photo()]);
    await pair();
    await on('phone'); await deletePiece(id);
    await on('laptop'); await updatePiece(id, { name: 'Kept' });
    await on(first); await pass();
    await on(first === 'phone' ? 'laptop' : 'phone'); await pass();
    await on(first); await pass();
    for (const d of ['phone', 'laptop']) { await on(d); expect(await names()).toEqual(['Kept']); expect(await db.photos.count()).toBe(1); }
    expect(a.photos.size).toBe(1);
  }
});

test('diary photos reach the other device and leave with their wear, in either order with piece photos', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops' }, [photo(1)]);
  const worn = await logWear('2026-12-24', { pieceIds: [tee] }, photo(2));
  const before = await seen();
  await pair();
  expect(await seen()).toEqual(before);
  expect(a.photos.size).toBe(2);
  const undo = await setSnap(worn, photo(3)); await pass();
  await on('phone'); await pass();
  expect([await db.snaps.count(), a.photos.size]).toEqual([1, 2]);
  await on('laptop'); await undo(); await pass();
  await on('phone'); await pass();
  expect((await seen()).snaps).toEqual(before.snaps);
  await removeEntry(worn); await pass();
  await on('laptop'); await pass();
  expect([await db.snaps.count(), await db.photos.count(), a.photos.size]).toEqual([0, 1, 1]);
});

test('restoring or wiping clears diary photos from the account too', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops' });
  const backup = JSON.stringify(await exportBackup());
  await logWear('2026-12-24', { pieceIds: [tee] }, photo());
  await pair();
  expect(a.photos.size).toBe(1);
  await restoreBackup(readBackup(backup)); await pass();
  expect(a.photos.size).toBe(0);
  await logWear('2026-12-25', { pieceIds: [tee] }, photo()); await pass();
  expect(a.photos.size).toBe(1);
  await clearEverything(); await pass();
  await on('phone'); await pass();
  expect([a.photos.size, await db.snaps.count(), await db.sent.count()]).toEqual([0, 0, 0]);
});

test('a tab still on 0.6.0 leaves diary photos alone', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops' }, [photo(1)]);
  await logWear('2026-12-24', { pieceIds: [tee] }, photo(2));
  await pair();
  // What 0.6.0 does at the end of every pass, on the tables it knows.
  const used = new Set((await db.pieces.toArray()).flatMap((p) => p.photoIds));
  const drop = (await db.synced.where('kind').equals('photos').toArray()).map((s) => s.id).filter((id) => !used.has(id));
  expect(drop).toEqual([]);
  await db.photos.bulkDelete((await db.photos.toCollection().primaryKeys()).filter((id) => !used.has(id)));
  await pass();
  expect([await db.photos.count(), await db.snaps.count(), a.photos.size]).toEqual([1, 1, 2]);
});

test('undoing something that was already synced puts it back everywhere', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops' });
  await saveOutfit({ name: 'Plain', pieceIds: [tee] });
  const worn = await logWear('2026-12-24', { pieceIds: [tee] });
  await pair();
  await on('phone');
  const before = await seen();
  const undo = await letGo(tee, 'sold', 10);
  await pass(); await undo(); await pass();
  await on('laptop'); await pass();
  expect(await seen()).toEqual(before);
  await letGo(tee, 'donated'); await bringBack(tee); await removeEntry(worn); await pass();
  const after = await seen();
  await on('phone'); await pass();
  expect(await seen()).toEqual(after);
});

test('a lost answer does not repeat or lose anything', async () => {
  await addPiece({ name: 'Tee', category: 'Tops' }, [photo()]);
  await joinAccount('me', 'me@example.test');
  a.net.fail = () => 'after';
  for (let i = 0; i < 4; i++) await expect(pass()).rejects.toThrow('offline');
  a.net.fail = () => undefined;
  await pass();
  expect(a.live('pieces')).toHaveLength(1);
  expect(await names()).toEqual(['Tee']);
  expect(await changes()).toEqual([]);
});

test('restoring a backup replaces the account too', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops' }, [photo()]);
  const backup = JSON.stringify(await exportBackup());
  await pair();
  await on('phone'); await deletePiece(tee); await addPiece({ name: 'Coat', category: 'Outerwear' }); await pass();
  await restoreBackup(readBackup(backup)); await pass();
  await on('laptop'); await pass();
  expect(await names()).toEqual(['Tee']);
  expect(await db.photos.count()).toBe(1);
});

test('deleting everything empties the account and the other device', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops' }, [photo()]);
  await saveOutfit({ name: 'Plain', pieceIds: [tee] });
  await pair();
  await clearEverything(); await pass();
  expect(a.live('pieces').length + a.live('outfits').length + a.photos.size).toBe(0);
  await on('phone'); await pass();
  expect(await names()).toEqual([]);
});

test('samples never reach an account', async () => {
  await joinAccount('me', 'me@example.test');
  await loadSample(); await pass();
  expect(a.rows.size).toBe(0);
  await clearSample(); await addPiece({ name: 'Mine', category: 'Tops' }); await pass();
  expect(a.live('pieces').map((r) => r.body!.name)).toEqual(['Mine']);
});

test('signing out stops syncing, and coming back carries on', async () => {
  const id = await addPiece({ name: 'Tee', category: 'Tops' });
  await pair();
  await leaveAccount(); await deletePiece(id); await addPiece({ name: 'While out', category: 'Tops' }); await pass();
  expect(a.live('pieces').map((r) => r.body!.name)).toEqual(['Tee']);
  await joinAccount('me', 'me@example.test'); await pass();
  expect(a.live('pieces').map((r) => r.body!.name)).toEqual(['While out']);
});

test('another account starts fresh, and forgetting one deletes nothing from it', async () => {
  await addPiece({ name: 'Tee', category: 'Tops' }, [photo()]);
  await pair();
  const first = a;
  await forgetAccount(true);
  expect(await names()).toEqual([]);
  a = account(); await joinAccount('someone', 'else@example.test'); await pass();
  expect(await names()).toEqual([]);
  expect(first.live('pieces')).toHaveLength(1);
  expect(first.photos.size).toBe(1);
});

test('a pass stops if the account is left half way', async () => {
  await addPiece({ name: 'Tee', category: 'Tops' });
  await joinAccount('me', 'me@example.test');
  const { push } = a.server;
  a.server.push = async (c) => { await forgetAccount(true); return push(c); };
  await expect(pass()).rejects.toThrow();
  expect(await db.meta.count() + await db.synced.count() + await db.pieces.count()).toBe(0);
});

test('thousands of rows go across in pages', async () => {
  await db.entries.bulkAdd(Array.from({ length: 1234 }, (_, i) => ({ id: `e${i}`, createdAt: 1, updatedAt: i + 1, day: '2026-01-01', kind: 'worn' as const, pieceIds: [] })));
  await pair();
  expect(await db.entries.count()).toBe(1234);
});

// Random edits on two devices with a connection that keeps failing. Whatever happens, they have to agree in the end.
test.each(Array.from({ length: Number(import.meta.env.SEEDS ?? 40) }, (_, i) => i + Number(import.meta.env.FROM ?? 1)))('two devices always end up the same (%i)', async (seed) => {
  let s = seed * 7919;
  const rnd = (n: number) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n; };
  const pick = async <T extends { id: string }>(list: Promise<T[]>) => { const l = await list; return l.length ? l.sort((x, y) => (x.id < y.id ? -1 : 1))[rnd(l.length)] : undefined; };
  /** Photos somebody threw away, by replacing them or deleting their piece. */
  const binned = new Set<string>();
  await pair();
  for (let step = 0; step < 40; step++) {
    await on(rnd(2) ? 'phone' : 'laptop');
    const p = await pick(db.pieces.toArray()), o = await pick(db.outfits.toArray()), e = await pick(db.entries.toArray());
    switch (rnd(12)) {
      case 0: case 1: await addPiece({ name: `Piece ${step}`, category: 'Tops' }, rnd(2) ? [photo(step)] : []); break;
      case 2: if (p) { const swap = !rnd(3); if (swap) p.photoIds.forEach((x) => binned.add(x)); await updatePiece(p.id, { name: `Renamed ${step}` }, swap ? [photo(step)] : undefined); } break;
      case 3: if (p) { p.photoIds.forEach((x) => binned.add(x)); await deletePiece(p.id); } break;
      case 4: if (p) await saveOutfit({ name: `Look ${step}`, pieceIds: [p.id] }); break;
      case 5: if (p) await logWear('2026-12-24', { pieceIds: [p.id] }, rnd(2) ? photo(step) : undefined); break;
      case 6: if (e) { if (e.photo) binned.add(e.photo); await removeEntry(e.id); } break;
      case 8: if (e?.kind === 'worn') { if (e.photo) binned.add(e.photo); await setSnap(e.id, rnd(3) ? photo(step) : undefined); } break;
      case 7: if (o && rnd(2)) await deleteOutfit(o.id); else if (p) await letGo(p.id, 'given'); break;
      default:
        a.net.fail = () => (rnd(4) ? undefined : rnd(2) ? 'before' : 'after');
        await pass().catch((err: Error) => { if (err.message !== 'offline') throw err; });
        a.net.fail = () => undefined;
    }
  }
  for (const d of ['phone', 'laptop', 'phone', 'laptop']) { await on(d); await pass(); }
  const laptop = await seen();
  expect(await changes()).toEqual([]);
  await on('phone');
  expect(await seen()).toEqual(laptop);
  expect(await changes()).toEqual([]);
  // The account and both devices hold the same photos, and none that nothing uses.
  const kept = [...laptop.photos as string[], ...laptop.snaps as string[]];
  expect([...a.photos.keys()].sort()).toEqual([...kept].sort());
  const used = [...(await db.pieces.toArray()).flatMap((p) => p.photoIds), ...(await db.entries.toArray()).flatMap((x) => x.photo ?? [])];
  expect(used).toEqual(expect.arrayContaining(kept));
  // One can only be gone if it was thrown away on a device before the other, which then kept the piece, had fetched it.
  expect(used.filter((x) => !kept.includes(x) && !binned.has(x))).toEqual([]);
});
