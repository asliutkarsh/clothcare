import { db, defaults, getSettings, inSample } from './db';
import type { Entry, Photo, Piece, Settings, Synced } from './types';

/**
 * Keeps this device and an account the same. The device always works from its own copy, so nothing here is needed to use the app.
 *
 * `synced` remembers each row as the account last had it. Whatever differs from that is a change made here, however it was made,
 * so no other code has to know about syncing. When both sides changed the same row the later edit wins, and an edit always beats a deletion.
 */
export const kinds = ['pieces', 'outfits', 'entries', 'loads', 'trips', 'settings'] as const;
export type Kind = (typeof kinds)[number];

/** A row as the account has it. No body means it was deleted. */
export interface Change { kind: Kind; id: string; body: Record<string, unknown> | null; edited: number }
export interface Server {
  /** Changes numbered after `seq`, oldest first, up to PAGE of them. */
  pull: (seq: number) => Promise<(Change & { seq: number })[]>;
  /** `base` is the version a change was made from. Rows that have moved on since come back as they are now. */
  push: (changes: (Change & { base?: number })[]) => Promise<{ refused: Change[]; seq: number }>;
  putPhoto: (photo: Photo) => Promise<void>;
  getPhoto: (id: string) => Promise<Pick<Photo, 'type' | 'data'> | undefined>;
  dropPhotos: (ids: string[]) => Promise<void>;
}
export const PAGE = 500;
const BATCH = 200;

const key = (kind: string, id: string) => `${kind}:${id}`;
const tables = () => [...kinds.map((k) => db.table(k)), db.photos, db.snaps, db.synced, db.sent, db.meta];
/** These belong to the device, not the person. */
const local = ({ theme, sample, lastBackup }: Settings) => ({ theme, sample, lastBackup });
const outgoing = (kind: Kind, row: object) => {
  if (kind !== 'settings') return row as Record<string, unknown>;
  const { theme: _, sample: __, lastBackup: ___, ...shared } = row as Settings;
  return shared;
};
/** Always later than the version it replaces, even if this device's clock runs behind or an undo brought back an older row. */
const editedAt = (row: { updatedAt: number }, was?: Synced) => Math.max(row.updatedAt, (was?.edited ?? 0) + 1);

/** A photo's mark says whether it is certain to be in the account. One that might be has to be sent again, and cleared away if it isn't used. */
const THERE = 0, UNSURE = -1;
/** Photos never change and belong to one row each, so they follow those rows instead of being merged themselves. */
interface Shelf {
  uses: (row: unknown) => string[];
  photos: typeof db.photos;
  marks: () => Promise<{ id: string; local: number }[]>;
  mark: (ids: string[], local: number) => Promise<unknown>;
  unmark: (ids: string[]) => Promise<unknown>;
}
const shelves: Partial<Record<Kind, Shelf>> = {
  pieces: {
    uses: (row) => (row as Piece).photoIds, photos: db.photos,
    marks: () => db.synced.where('kind').equals('photos').toArray(),
    mark: (ids, local) => db.synced.bulkPut(ids.map((id) => ({ key: key('photos', id), kind: 'photos', id, local, edited: 0 }))),
    unmark: (ids) => db.synced.bulkDelete(ids.map((id) => key('photos', id))),
  },
  entries: {
    uses: (row) => { const { photo } = row as Entry; return photo ? [photo] : []; }, photos: db.snaps,
    marks: () => db.sent.toArray(),
    mark: (ids, local) => db.sent.bulkPut(ids.map((id) => ({ id, local }))),
    unmark: (ids) => db.sent.bulkDelete(ids),
  },
};

type Mine = Change & { base?: number; local: number };

/** Everything changed on this device since it last matched the account. */
export async function changes(): Promise<Mine[]> {
  return db.transaction('r', tables(), async () => {
    const was = new Map((await db.synced.toArray()).map((s) => [s.key, s]));
    const out: Mine[] = [];
    for (const kind of kinds) {
      for (const row of await db.table(kind).toArray()) {
        const s = was.get(key(kind, row.id));
        was.delete(key(kind, row.id));
        if (row.updatedAt !== s?.local) out.push({ kind, id: row.id, body: outgoing(kind, row), edited: editedAt(row, s), base: s?.edited, local: row.updatedAt });
      }
    }
    for (const s of was.values()) if (s.kind !== 'photos') out.push({ kind: s.kind, id: s.id, body: null, edited: Math.max(Date.now(), s.edited + 1), base: s.edited, local: 0 });
    return out;
  });
}

/** Runs only while this device still belongs to the account the work was started for. */
const forAccount = (account: string, job: () => Promise<void>) => db.transaction('rw', tables(), async () => {
  const now = await db.meta.get('account');
  if (now?.id !== account || now.out) throw new Stopped();
  await job();
});
export class Stopped extends Error {}

async function merge(account: string, list: Change[], cursor?: number) {
  await forAccount(account, async () => {
    for (const { kind, id, body, edited } of list) {
      const table = db.table(kind);
      const k = key(kind, id);
      const was = await db.synced.get(k);
      if (was?.edited === edited) continue;
      const mine = await table.get(id);
      const changed = mine && mine.updatedAt !== was?.local;
      // Settings start out as defaults on every device, so an account's own come first.
      const keep = changed && (!body || (kind === 'settings' && !was ? false : editedAt(mine, was) > edited));
      if (keep) {
        await db.synced.put({ key: k, kind, id, local: -1, edited });
        // The other side may have thrown away photos this version still uses, so they are sent again.
        const shelf = shelves[kind], theirs = shelf && body ? shelf.uses(body) : [];
        await shelf?.mark(shelf.uses(mine).filter((p) => !theirs.includes(p)), UNSURE);
      } else if (body) {
        const joined = kind === 'settings' && (await settings(body, !was));
        await table.put(joined || body);
        const added = joined && joined.categories.length > (body.categories as string[]).length;
        await db.synced.put({ key: k, kind, id, local: added ? -1 : body.updatedAt as number, edited });
        // Photos are always sent before the row that uses them.
        await shelves[kind]?.mark(shelves[kind].uses(body), THERE);
      } else {
        await table.delete(id);
        await db.synced.delete(k);
      }
    }
    if (cursor !== undefined) await db.meta.update('account', { cursor });
  });
}

async function settings(body: Record<string, unknown>, first: boolean): Promise<Settings> {
  const mine = await getSettings();
  const next = { ...defaults, ...body, ...local(mine), id: 'me' as const };
  if (first) {
    // Pieces already on this device keep the categories they are in.
    const used = new Set((await db.pieces.toArray()).map((p) => p.category));
    next.categories = [...next.categories, ...mine.categories.filter((c) => used.has(c) && !next.categories.includes(c))];
  }
  return next;
}

/** Does something to each, a few at a time. */
async function each<T>(list: T[], job: (item: T) => Promise<void>) {
  const queue = [...list];
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => { for (let x = queue.shift(); x !== undefined; x = queue.shift()) await job(x); }));
}

const usedOn = async (kind: Kind, shelf: Shelf) => new Set((await db.table(kind).toArray()).flatMap(shelf.uses));
/** Every photo there is a use for, or a trace of, with the shelf it belongs to. */
async function photoState() {
  return db.transaction('r', tables(), async () => {
    const all = await Promise.all((Object.entries(shelves) as [Kind, Shelf][]).map(async ([kind, shelf]) => {
      const used = await usedOn(kind, shelf), here = new Set(await shelf.photos.toCollection().primaryKeys()), marks = await shelf.marks();
      const there = new Set(marks.filter((s) => s.local === THERE).map((s) => s.id));
      const of = (ids: string[]) => ids.map((id) => ({ id, shelf }));
      return { up: of([...used].filter((id) => here.has(id) && !there.has(id))), down: of([...used].filter((id) => !here.has(id))), drop: of(marks.map((s) => s.id).filter((id) => !used.has(id))) };
    }));
    return { up: all.flatMap((x) => x.up), down: all.flatMap((x) => x.down), drop: all.flatMap((x) => x.drop) };
  });
}

/** Photos the account doesn't have, so they aren't asked for on every pass. */
const missing = new Set<string>();

export interface Options {
  /** Only talk to the account if something changed here. */
  onlyIfChanged?: boolean;
  onPhoto?: (id: string) => void;
}

/** One full pass. Safe to stop at any point and start again. */
export async function sync(server: Server, { onlyIfChanged, onPhoto }: Options = {}): Promise<void> {
  const account = await db.meta.get('account');
  if (!account || account.out || (await inSample())) return;
  if (onlyIfChanged && !(await changes()).length) return;
  const me = account.id;

  let cursor = account.cursor;
  for (;;) {
    const page = await server.pull(cursor);
    if (!page.length) break;
    cursor = page.at(-1)!.seq;
    await merge(me, page, cursor);
    if (page.length < PAGE) break;
  }

  // Photos go up before the rows that use them, so no other device sees one whose photo isn't there yet.
  await each((await photoState()).up, async ({ id, shelf }) => {
    const photo = await shelf.photos.get(id);
    if (!photo) return;
    // Noted first: if the answer gets lost, the photo is still known about.
    await forAccount(me, async () => { await shelf.mark([id], UNSURE); });
    await server.putPhoto(photo);
    await forAccount(me, async () => { await shelf.mark([id], THERE); });
  });

  // Another device can get in between, so what was refused is merged and tried again.
  for (let round = 0; round < 5; round++) {
    const mine = await changes();
    if (!mine.length) break;
    for (let i = 0; i < mine.length; i += BATCH) {
      const batch = mine.slice(i, i + BATCH);
      const { refused, seq } = await server.push(batch.map(({ local: _, ...c }) => c));
      const no = new Set(refused.map((r) => key(r.kind, r.id)));
      const yes = batch.filter((c) => !no.has(key(c.kind, c.id)));
      await forAccount(me, async () => {
        await db.synced.bulkPut(yes.filter((c) => c.body).map((c) => ({ key: key(c.kind, c.id), kind: c.kind, id: c.id, local: c.local, edited: c.edited })));
        await db.synced.bulkDelete(yes.filter((c) => !c.body).map((c) => key(c.kind, c.id)));
        // Nobody else wrote in the meantime, so there is no need to read our own changes back.
        if (seq - yes.length === cursor) { cursor = seq; await db.meta.update('account', { cursor }); }
      });
      if (refused.length) await merge(me, refused);
    }
  }

  const { down, drop } = await photoState();
  await each(down.filter(({ id }) => !missing.has(id)), async ({ id, shelf }) => {
    const photo = await server.getPhoto(id);
    if (!photo) { missing.add(id); return; }
    const now = Date.now();
    await forAccount(me, async () => {
      await shelf.photos.put({ id, createdAt: now, updatedAt: now, ...photo });
      await shelf.mark([id], THERE);
    });
    onPhoto?.(id);
  });

  // Last, because by now the account agrees that nothing uses them.
  for (let i = 0; i < drop.length; i += BATCH) {
    const some = drop.slice(i, i + BATCH);
    await server.dropPhotos(some.map((x) => x.id));
    await forAccount(me, async () => { for (const shelf of new Set(some.map((x) => x.shelf))) await shelf.unmark(some.filter((x) => x.shelf === shelf).map((x) => x.id)); });
  }
  await forAccount(me, async () => {
    for (const [kind, shelf] of Object.entries(shelves) as [Kind, Shelf][]) {
      const used = await usedOn(kind, shelf);
      await shelf.photos.bulkDelete((await shelf.photos.toCollection().primaryKeys()).filter((id) => !used.has(id)));
    }
    await db.meta.update('account', { at: Date.now() });
  });
}

/** Ties this device to an account. Coming back to the same one carries on where it stopped. */
export const joinAccount = (id: string, email: string, google = false) => db.transaction('rw', db.meta, db.synced, db.sent, async () => {
  const was = await db.meta.get('account');
  if (was?.id !== id) { await db.synced.clear(); await db.sent.clear(); }
  await db.meta.put({ key: 'account', id, email, ...(google && { google: 1 as const }), cursor: was?.id === id ? was.cursor : 0, at: was?.id === id ? was.at : undefined });
});

/** Stops syncing and keeps the wardrobe here. */
export const leaveAccount = () => db.meta.update('account', { out: 1 });

/** Forgets the account, and with `wipe` the wardrobe too. Nothing is deleted from the account. */
export const forgetAccount = (wipe: boolean) => db.transaction('rw', db.tables, async () => {
  await Promise.all((wipe ? db.tables : [db.meta, db.synced, db.sent]).map((t) => t.clear()));
});
