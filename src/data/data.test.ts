import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { clearEverything, addPiece, deleteOutfit, deletePiece, finishWash, logWear, packPieces, planLook, removeEntry, saveCategories, saveOutfit, saveTrip, setCare, setFeel, setMend, setSnap, setTripDay, updatePiece } from './actions';
import { clearSample, loadSample } from '../lib/sample';
import { exportBackup, readBackup, restoreBackup } from './backup';
import { addDays, daysBetween, today, weekOf } from './days';
import { db, getSettings, saveSettings } from './db';
import { costPerWear, health, wearsByPiece, wearsSinceWash } from './stats';

const D = '2026-12-23';
const care = async (id: string) => (await db.pieces.get(id))?.status;
const photo = () => ({ type: 'image/png', data: new Uint8Array([137, 80, 78, 71, 0, 255]).buffer });

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); });

test('a piece needs a name and a category', async () => {
  await expect(addPiece({ name: '  ', category: 'Tops' })).rejects.toThrow('name');
  await expect(addPiece({ name: 'Tee', category: '' })).rejects.toThrow('category');
  expect(await db.pieces.count()).toBe(0);
});

test('replacing a photo leaves no orphan behind', async () => {
  const id = await addPiece({ name: 'Tee', category: 'Tops' }, [photo()]);
  await updatePiece(id, { name: 'White tee' }, [photo()]);
  expect(await db.photos.count()).toBe(1);
  await updatePiece(id, {}, []);
  expect(await db.photos.count()).toBe(0);
});

test('wearing a look marks its pieces dirty, once per day', async () => {
  const a = await addPiece({ name: 'Oxford', category: 'Tops' });
  const outfitId = await saveOutfit({ name: 'First Frost', pieceIds: [a, a] });
  const plan = await planLook(D, { outfitId });
  const worn = await logWear(D, { outfitId });
  expect(worn).toBe(plan);
  expect(await logWear(D, { outfitId })).toBe(worn);
  expect(await db.entries.count()).toBe(1);
  expect(await care(a)).toBe('dirty');
});

test('care status is left alone when auto-update is off', async () => {
  await saveSettings({ autoCare: false });
  const a = await addPiece({ name: 'Trench', category: 'Outerwear' });
  await logWear(D, { pieceIds: [a] });
  expect(await care(a)).toBe('clean');
});

test('undoing a wear restores care status', async () => {
  const a = await addPiece({ name: 'Shirt', category: 'Tops', status: 'press' });
  await removeEntry(await logWear(D, { pieceIds: [a] }));
  expect(await care(a)).toBe('press');
});

test('undoing two wears in either order ends clean', async () => {
  for (const order of [[0, 1], [1, 0]]) {
    const a = await addPiece({ name: 'Jean', category: 'Bottoms' });
    const wears = [await logWear(D, { pieceIds: [a] }), await logWear(addDays(D, 1), { pieceIds: [a] })];
    await removeEntry(wears[order[0]]);
    expect(await care(a)).toBe('dirty');
    await removeEntry(wears[order[1]]);
    expect(await care(a)).toBe('clean');
  }
});

test('undoing a wear does not dirty a piece washed since', async () => {
  const a = await addPiece({ name: 'Jean', category: 'Bottoms' });
  const wear = await logWear(D, { pieceIds: [a] });
  await finishWash([a]);
  await removeEntry(wear);
  expect(await care(a)).toBe('clean');
});

test('a finished wash sends pieces that need it to pressing', async () => {
  const a = await addPiece({ name: 'Tee', category: 'Tops', status: 'dirty' });
  const b = await addPiece({ name: 'Oxford', category: 'Tops', status: 'dirty', needsPress: true });
  await finishWash([a, b]);
  expect([await care(a), await care(b)]).toEqual(['clean', 'press']);
  await expect(finishWash([])).rejects.toThrow('at least one');
});

test('deleting a piece clears it from outfits and plans but keeps history', async () => {
  const a = await addPiece({ name: 'A', category: 'Tops' }, [photo()]);
  const b = await addPiece({ name: 'B', category: 'Tops' });
  const outfitId = await saveOutfit({ name: 'Look', pieceIds: [a, b] });
  await logWear(D, { outfitId });
  const plan = await planLook(addDays(D, 1), { outfitId });
  await deletePiece(a);
  expect((await db.outfits.get(outfitId))?.pieceIds).toEqual([b]);
  expect((await db.entries.get(plan))?.pieceIds).toEqual([b]);
  expect((await db.entries.where('day').equals(D).first())?.pieceIds).toContain(a);
  expect(await db.photos.count()).toBe(0);
});

test('deleting an outfit removes its plans and keeps its wears', async () => {
  const a = await addPiece({ name: 'A', category: 'Tops' });
  const outfitId = await saveOutfit({ name: 'Look', pieceIds: [a] });
  await logWear(D, { outfitId });
  await planLook(addDays(D, 1), { outfitId });
  await deleteOutfit(outfitId);
  expect((await db.entries.toArray()).map((e) => e.kind)).toEqual(['worn']);
});

test('trips cover every day and reject bad dates', async () => {
  const id = await saveTrip({ name: 'Lisbon', city: 'Lisbon', start: '2026-12-28', end: '2027-01-01' });
  expect((await db.trips.get(id))?.days.map((d) => d.day)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
  await expect(saveTrip({ name: '', city: 'Rome', start: '2027-01-02', end: '2027-01-01' })).rejects.toThrow('ends before');
  await expect(saveTrip({ name: '', city: 'Rome', start: '', end: '2027-01-01' })).rejects.toThrow();
});

test('dates survive month ends, leap days and clock changes', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  expect(daysBetween('2026-03-01', '2026-11-30')).toBe(274);
  expect(weekOf(D)[0]).toBe('2026-12-21');
  expect(weekOf(D, false)[0]).toBe('2026-12-20');
  expect(weekOf('2026-12-27')[0]).toBe('2026-12-21');
});

test('stats count worn looks only', async () => {
  const a = await addPiece({ name: 'A', category: 'Tops', price: 60 });
  await addPiece({ name: 'B', category: 'Tops' });
  await logWear(D, { pieceIds: [a] });
  await logWear(addDays(D, 1), { pieceIds: [a] });
  await planLook(addDays(D, 2), { pieceIds: [a] });
  const wears = wearsByPiece(await db.entries.toArray());
  expect(wears.get(a)).toEqual({ count: 2, last: '2026-12-24' });
  expect(costPerWear(60, 2)).toBe(30);
  expect(costPerWear(60, 0)).toBe(60);
  expect(costPerWear(undefined, 3)).toBeUndefined();
  // A piece added today hasn't had the chance to be worn yet, so it isn't held against anyone.
  expect(health(await db.pieces.toArray(), wears, D).unworn).toHaveLength(0);
  const old = (await db.pieces.toArray()).map((p) => ({ ...p, createdAt: 0 }));
  expect(health(old, wears, addDays(D, 2)).percent).toBe(50);
  expect(health([], wears, D).percent).toBe(100);
});

test('a backup restores everything, including photos', async () => {
  const a = await addPiece({ name: 'Trench', category: 'Outerwear', price: 120 }, [photo()]);
  await saveOutfit({ name: 'Look', pieceIds: [a] });
  await logWear(D, { pieceIds: [a] });
  await saveSettings({ name: 'Maya', theme: 'dark' });
  const before = await exportBackup();
  const text = JSON.stringify(before);
  await Promise.all(db.tables.map((t) => t.clear()));
  await restoreBackup(readBackup(text));
  const after = await exportBackup();
  expect({ ...after, exportedAt: '' }).toEqual({ ...before, exportedAt: '' });
  expect((await getSettings()).theme).toBe('dark');
});

test('a backup without photos keeps the photos already on the device', async () => {
  await addPiece({ name: 'Trench', category: 'Outerwear' }, [photo()]);
  await restoreBackup(readBackup(JSON.stringify(await exportBackup(false))));
  expect(await db.photos.count()).toBe(1);
});

test('bad backups are refused and change nothing', async () => {
  await addPiece({ name: 'Keep me', category: 'Tops' });
  expect(() => readBackup('{nope')).toThrow('valid JSON');
  expect(() => readBackup('null')).toThrow('ClothCare backup');
  expect(() => readBackup('{"app":"other"}')).toThrow('ClothCare backup');
  expect(() => readBackup('{"app":"clothcare","version":99}')).toThrow('newer version');
  expect(() => readBackup('{"app":"clothcare","version":3,"pieces":[{"id":"x"}]}')).toThrow('pieces');
  const dup = { ...(await exportBackup()), pieces: [1, 2].map(() => ({ id: 'same', name: 'x', category: 'Tops', status: 'clean', tags: [], photoIds: [] })) };
  await expect(restoreBackup(readBackup(JSON.stringify(dup)))).rejects.toThrow();
  expect((await db.pieces.toArray()).map((p) => p.name)).toEqual(['Keep me']);
});

test('keeping, adding and reordering photos only removes the dropped ones', async () => {
  const id = await addPiece({ name: 'Coat', category: 'Outerwear' }, [photo(), photo()]);
  const [first, second] = (await db.pieces.get(id))!.photoIds;
  await updatePiece(id, {}, [second, photo()]);
  const after = (await db.pieces.get(id))!.photoIds;
  expect(after[0]).toBe(second);
  expect(after).toHaveLength(2);
  expect(await db.photos.get(first)).toBeUndefined();
  expect(await db.photos.count()).toBe(2);
});

test('changing trip dates keeps day notes, and packing skips pieces already listed', async () => {
  const a = await addPiece({ name: 'A', category: 'Tops' });
  const input = { name: '', city: 'Rome', start: '2027-01-01', end: '2027-01-03' };
  const id = await saveTrip(input);
  await setTripDay(id, '2027-01-02', { title: 'Museums' });
  await packPieces(id, [a, a]);
  await packPieces(id, [a]);
  await saveTrip({ ...input, end: '2027-01-04' }, id);
  const trip = (await db.trips.get(id))!;
  expect(trip.days.map((d) => d.title)).toEqual([undefined, 'Museums', undefined, undefined]);
  expect(trip.packing).toHaveLength(1);
});

test('shoes and coats stay clean after a wear', async () => {
  const [top, coat, shoes] = [await addPiece({ name: 'Tee', category: 'Tops' }), await addPiece({ name: 'Trench', category: 'Outerwear' }), await addPiece({ name: 'Loafers', category: 'Shoes' })];
  const e = await logWear(D, { pieceIds: [top, coat, shoes] });
  expect([await care(top), await care(coat), await care(shoes)]).toEqual(['dirty', 'clean', 'clean']);
  await removeEntry(e);
  expect(await care(top)).toBe('clean');
});

test('renaming categories moves their pieces, even when two swap names', async () => {
  const a = await addPiece({ name: 'Tee', category: 'Tops' }), b = await addPiece({ name: 'Jeans', category: 'Bottoms' });
  await saveCategories([{ was: 'Tops', name: 'Bottoms' }, { was: 'Bottoms', name: 'Tops' }, { name: ' Swim ' }]);
  expect([(await db.pieces.get(a))!.category, (await db.pieces.get(b))!.category]).toEqual(['Bottoms', 'Tops']);
  expect((await getSettings()).categories).toEqual(['Bottoms', 'Tops', 'Swim']);
  await expect(saveCategories([{ name: 'Tops' }, { name: 'tops' }])).rejects.toThrow('own name');
});

test('the sample wardrobe loads once and clears without losing preferences', async () => {
  await saveSettings({ name: 'Ada', currency: 'EUR' });
  await loadSample(); await loadSample();
  expect(await db.pieces.filter((p) => !p.wish).count()).toBe(24);
  expect(await db.pieces.filter((p) => !!p.wish).count()).toBe(3);
  const ids = new Set(await db.pieces.toCollection().primaryKeys());
  expect((await db.entries.toArray()).every((e) => e.pieceIds.every((p) => ids.has(p)))).toBe(true);
  await clearSample();
  expect(await db.pieces.count()).toBe(0);
  expect(await getSettings()).toMatchObject({ name: 'Ada', currency: 'EUR', sample: false });
});

test('a new look gets its own id when the form has none to give', async () => {
  const a = await addPiece({ name: 'Tee', category: 'Tops' });
  const id = await saveOutfit({ id: undefined, name: 'Sunday', pieceIds: [a] });
  expect(id).toBeTruthy();
  expect(await saveOutfit({ id, name: 'Sunday slow', pieceIds: [a] })).toBe(id);
  expect((await db.outfits.toArray()).map((o) => o.name)).toEqual(['Sunday slow']);
});

const wearOn = (n: number, ...pieceIds: string[]) => logWear(addDays(today(), n), { pieceIds });
const unwashed = async (id: string) => wearsSinceWash(await db.entries.toArray(), new Map((await db.pieces.toArray()).map((p) => [p.id, p]))).get(id) ?? 0;

test('a piece goes to the wash after the wears it was given, and starts over once washed', async () => {
  const jeans = await addPiece({ name: 'Jeans', category: 'Bottoms', washEvery: 3 });
  await wearOn(-3, jeans); await wearOn(-2, jeans);
  expect([await care(jeans), await unwashed(jeans)]).toEqual(['clean', 2]);
  await wearOn(-1, jeans);
  expect([await care(jeans), await unwashed(jeans)]).toEqual(['dirty', 3]);
  await finishWash([jeans]);
  expect([await care(jeans), await unwashed(jeans)]).toEqual(['clean', 0]);
  await wearOn(0, jeans);
  expect([await care(jeans), await unwashed(jeans)]).toEqual(['clean', 1]);
});

test('a category sets the wears for its pieces, a piece can differ, and 0 leaves it to the person', async () => {
  await saveSettings({ washAfter: { Bottoms: 2, Tops: 0, Shoes: 1 } });
  const [jeans, chinos, tee, shoes] = [await addPiece({ name: 'Jeans', category: 'Bottoms' }), await addPiece({ name: 'Chinos', category: 'Bottoms', washEvery: 1 }), await addPiece({ name: 'Tee', category: 'Tops' }), await addPiece({ name: 'Canvas shoes', category: 'Shoes' })];
  await wearOn(-1, jeans, chinos, tee, shoes);
  expect([await care(jeans), await care(chinos), await care(tee), await care(shoes)]).toEqual(['clean', 'dirty', 'clean', 'dirty']);
  await wearOn(0, jeans, tee);
  expect([await care(jeans), await care(tee)]).toEqual(['dirty', 'clean']);
  await saveCategories([{ was: 'Bottoms', name: 'Trousers' }, { was: 'Tops', name: 'Tops' }]);
  expect((await getSettings()).washAfter).toEqual({ Trousers: 2, Tops: 0 });
});

test('undoing any one of the wears leaves the wash pile right', async () => {
  for (const gone of [0, 1, 2]) {
    const jeans = await addPiece({ name: 'Jeans', category: 'Bottoms', washEvery: 2 });
    const wears = [await wearOn(-3, jeans), await wearOn(-2, jeans), await wearOn(-1, jeans)];
    expect(await care(jeans)).toBe('dirty');
    await removeEntry(wears[gone]);
    expect([gone, await care(jeans)]).toEqual([gone, 'dirty']);
    const [next, last] = wears.filter((_, i) => i !== gone);
    await removeEntry(next);
    expect([gone, await care(jeans), await unwashed(jeans)]).toEqual([gone, 'clean', 1]);
    await wearOn(0, jeans);
    expect(await care(jeans)).toBe('dirty');
    await removeEntry(last);
    expect(await care(jeans)).toBe('clean');
  }
});

test('a wear from before the last wash does not count, and undoing it changes nothing', async () => {
  const jeans = await addPiece({ name: 'Jeans', category: 'Bottoms', washEvery: 2 }), tee = await addPiece({ name: 'Tee', category: 'Tops' });
  const first = await wearOn(-5, jeans);
  await finishWash([jeans, tee]);
  await wearOn(-4, jeans, tee);
  expect([await care(jeans), await care(tee), await unwashed(jeans)]).toEqual(['clean', 'clean', 0]);
  await wearOn(0, jeans); await removeEntry(first);
  expect([await care(jeans), await unwashed(jeans)]).toEqual(['clean', 1]);
});

test('marking clean starts the count again, and undoing that brings it back', async () => {
  const jeans = await addPiece({ name: 'Jeans', category: 'Bottoms', washEvery: 3 });
  await wearOn(-1, jeans); await wearOn(0, jeans);
  const back = await setCare([jeans], 'dirty');
  await back();
  expect([await care(jeans), await unwashed(jeans)]).toEqual(['clean', 2]);
  await setCare([jeans], 'dirty');
  const undo = await setCare([jeans], 'clean');
  expect([await care(jeans), await unwashed(jeans)]).toEqual(['clean', 0]);
  await undo();
  expect([await care(jeans), await unwashed(jeans)]).toEqual(['dirty', 2]);
  await updatePiece(jeans, { status: 'clean' });
  expect(await unwashed(jeans)).toBe(0);
});

test('wears logged by an older version were settled then, so they are not counted again', async () => {
  const jeans = await addPiece({ name: 'Jeans', category: 'Bottoms', washEvery: 5 });
  await db.entries.bulkAdd([1, 2, 3, 4, 5, 6].map((n) => ({ id: `old${n}`, createdAt: n, updatedAt: n, day: addDays(today(), -n), kind: 'worn' as const, pieceIds: [jeans], before: { [jeans]: 'clean' as const } })));
  expect(await unwashed(jeans)).toBe(0);
  await wearOn(0, jeans);
  expect([await care(jeans), await unwashed(jeans)]).toEqual(['clean', 1]);
});

test('a photo stays with its wear through changes and undo, and goes when the wear goes', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops' }, [photo()]);
  const id = await logWear(D, { pieceIds: [tee] }, photo());
  const first = (await db.entries.get(id))!.photo!;
  expect(await db.snaps.get(first)).toBeTruthy();
  const undo = await setSnap(id, photo());
  expect((await db.entries.get(id))!.photo).not.toBe(first);
  expect(await db.snaps.count()).toBe(1);
  await undo();
  expect((await db.entries.get(id))!.photo).toBe(first);
  const back = await setSnap(id);
  expect([(await db.entries.get(id))!.photo, await db.snaps.count()]).toEqual([undefined, 0]);
  await back();
  expect(await db.snaps.toCollection().primaryKeys()).toEqual([first]);
  await removeEntry(id);
  expect([await db.snaps.count(), await db.photos.count(), await care(tee)]).toEqual([0, 1, 'clean']);
  await expect(setSnap(id, photo())).rejects.toThrow('calendar');
});

test('logging a look again with a photo adds the photo to it, and a plan can turn into both', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops' });
  const plan = await planLook(D, { pieceIds: [tee] });
  await expect(setSnap(plan, photo())).rejects.toThrow();
  expect(await logWear(D, { pieceIds: [tee] })).toBe(plan);
  expect(await logWear(D, { pieceIds: [tee] }, photo())).toBe(plan);
  expect((await db.entries.get(plan))!.photo).toBeTruthy();
  expect([await db.entries.count(), await db.snaps.count()]).toEqual([1, 1]);
});

test('backups carry diary photos, and one without photos keeps those already here', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops' }, [photo()]);
  await logWear(D, { pieceIds: [tee] }, photo());
  const full = JSON.stringify(await exportBackup()), light = JSON.stringify(await exportBackup(false));
  await restoreBackup(readBackup(light));
  expect([await db.photos.count(), await db.snaps.count()]).toEqual([1, 1]);
  await Promise.all(db.tables.map((t) => t.clear()));
  await restoreBackup(readBackup(full));
  expect([await db.photos.count(), await db.snaps.count()]).toEqual([1, 1]);
  expect((await db.snaps.toArray())[0].id).toBe((await db.entries.toArray())[0].photo);
  expect(() => readBackup(full.replace(/"photo":"[^"]+"/, '"photo":5'))).toThrow('entries');
});

test('a backup keeps care labels, the challenge and what was won, and lets go of a challenge it can’t read', async () => {
  const id = await addPiece({ name: 'Knit', category: 'Tops', label: { how: 'machine', temp: 30, gentle: true } });
  await saveSettings({ challenge: { kind: 'ten', start: '2026-12-01', pieceIds: [id] }, medals: [{ kind: 'fresh', on: '2026-11-01' }] });
  const text = JSON.stringify(await exportBackup());
  await clearEverything();
  await restoreBackup(readBackup(text));
  expect((await db.pieces.get(id))!.label).toEqual({ how: 'machine', temp: 30, gentle: true });
  expect(await getSettings()).toMatchObject({ challenge: { kind: 'ten', pieceIds: [id] }, medals: [{ kind: 'fresh', on: '2026-11-01' }] });
  await restoreBackup(readBackup(text.replace('"pieceIds":["' + id + '"]', '"pieceIds":7')));
  expect((await getSettings()).challenge).toBeUndefined();
  expect(() => readBackup(text.replace('"how":"machine"', '"how":"boil"'))).toThrow('pieces can’t be read');
});

test('mending and answers are kept, can be undone, and travel in a backup', async () => {
  const [tee, jeans] = [await addPiece({ name: 'Tee', category: 'Tops' }), await addPiece({ name: 'Jeans', category: 'Bottoms' })];
  await expect(setMend('nope', 'Hole')).rejects.toThrow('no longer exists');
  await setMend(tee, '  Small hole ');
  expect((await db.pieces.get(tee))!.mend).toEqual({ what: 'Small hole', on: today() });
  const back = await setMend(tee);
  expect((await db.pieces.get(tee))!.mend).toBeUndefined();
  await back();
  await db.entries.bulkAdd([{ id: 'w', createdAt: 1, updatedAt: 1, day: today(), kind: 'worn', pieceIds: [tee, jeans] }, { id: 'p', createdAt: 1, updatedAt: 1, day: addDays(today(), 1), kind: 'planned', pieceIds: [jeans] }]);
  await expect(setFeel('p', { love: 'yes' })).rejects.toThrow();
  const undo = await setFeel('w', { warmth: 'cold', temp: 9 });
  await setFeel('w', { warmth: 'cold', love: 'no', temp: 9 });
  await undo();
  expect((await db.entries.get('w'))!.feel).toBeUndefined();
  await setFeel('w', { love: 'fine' });
  const saved = JSON.parse(JSON.stringify(await exportBackup()));
  await clearEverything();
  await restoreBackup(readBackup(JSON.stringify(saved)));
  expect((await db.entries.get('w'))!.feel).toEqual({ love: 'fine' });
  expect((await db.pieces.get(tee))!.mend!.what).toBe('Small hole');
  const wrong = (change: (b: typeof saved) => void) => { const b = structuredClone(saved); change(b); return () => readBackup(JSON.stringify(b)); };
  const store = (b: typeof saved, name: string) => b[name] as Record<string, unknown>[];
  expect(wrong((b) => { store(b, 'entries')[0].feel = { love: 'maybe' }; })).toThrow();
  expect(wrong((b) => { store(b, 'pieces')[0].mend = 'hole'; })).toThrow();
});
