import { db, getSettings, saveSettings, stamp, wardrobe } from './db';
import { afterWash, newLoad, newPiece, packed, sameLook, toOutfit, toTrip, washedAfterWear, type OutfitInput, type PieceInput, type TripInput } from './rules';
import type { Away, Care, Day, Gone, PackItem, Photo } from './types';
import { today } from './days';

const touch = () => ({ updatedAt: Date.now() });

export const MAX_PHOTOS = 4;
export type NewPhoto = Pick<Photo, 'type' | 'data'>;
export { washedAfterWear, type PieceInput } from './rules';

const storePhotos = (photos: (string | NewPhoto)[]) =>
  Promise.all(photos.slice(0, MAX_PHOTOS).map((p) => (typeof p === 'string' ? p : db.photos.add({ ...stamp(), ...p }))));

export async function addPiece(input: PieceInput, photos: NewPhoto[] = []): Promise<string> {
  const piece = newPiece(input);
  return db.transaction('rw', db.pieces, db.photos, async () => db.pieces.add({ ...piece, photoIds: await storePhotos(photos) }));
}

/** Adds several pieces: all of them, or none if one can't be saved. */
export const addPieces = (list: { input: PieceInput; photos: NewPhoto[] }[]): Promise<string[]> =>
  db.transaction('rw', db.pieces, db.photos, async () => {
    const ids: string[] = [];
    for (const x of list) ids.push(await addPiece(x.input, x.photos));
    return ids;
  });

/** `photos` is the full new order: ids of photos to keep, and new photos to add. Leave it out to change none. */
export async function updatePiece(id: string, patch: Partial<PieceInput>, photos?: (string | NewPhoto)[]) {
  await db.transaction('rw', db.pieces, db.photos, async () => {
    const piece = await db.pieces.get(id);
    if (!piece) throw new Error('This piece no longer exists.');
    const next = { ...piece, ...patch, ...touch() };
    if (!next.name.trim() || !next.category) throw new Error('A piece needs a name and a category.');
    if (photos) {
      next.photoIds = await storePhotos(photos);
      await db.photos.bulkDelete(piece.photoIds.filter((p) => !next.photoIds.includes(p)));
    }
    await db.pieces.put({ ...next, name: next.name.trim() });
  });
}

/** Removes the piece and its photos, and takes it out of outfits, plans and packing lists. History stays. */
export async function deletePiece(id: string) {
  await db.transaction('rw', db.pieces, db.photos, db.outfits, db.entries, db.trips, async () => {
    const piece = await db.pieces.get(id);
    if (!piece) return;
    await db.photos.bulkDelete(piece.photoIds);
    await db.pieces.delete(id);
    const without = (row: { pieceIds: string[]; updatedAt: number }) => {
      if (!row.pieceIds.includes(id)) return;
      row.pieceIds = row.pieceIds.filter((p) => p !== id);
      row.updatedAt = Date.now();
    };
    await db.outfits.toCollection().modify(without);
    await db.entries.where('pieceIds').equals(id).and((e) => e.kind === 'planned').modify(without);
    await db.trips.toCollection().modify((t) => {
      if (t.packing.some((p) => p.pieceId === id)) Object.assign(t, { packing: t.packing.filter((p) => p.pieceId !== id) }, touch());
    });
  });
}

/** Takes a piece out of the wardrobe, looks and coming plans while its wears stay counted. Returns a way to undo all of it. */
export async function letGo(id: string, how: Gone['how'], got?: number): Promise<() => Promise<void>> {
  return db.transaction('rw', db.pieces, db.outfits, db.entries, db.trips, async () => {
    const piece = await db.pieces.get(id);
    if (!piece) throw new Error('This piece no longer exists.');
    const now = today();
    const outfits = await db.outfits.filter((o) => o.pieceIds.includes(id)).toArray();
    const plans = await db.entries.where('pieceIds').equals(id).and((e) => e.kind === 'planned' && e.day >= now).toArray();
    const trips = await db.trips.filter((t) => t.end >= now && t.packing.some((p) => p.pieceId === id)).toArray();
    const without = <T extends { pieceIds: string[] }>(row: T) => ({ ...row, pieceIds: row.pieceIds.filter((p) => p !== id), ...touch() });
    await db.pieces.put({ ...piece, away: undefined, archived: true, gone: { how, on: now, got: how === 'sold' ? got : undefined, looks: outfits.map((o) => o.id) }, ...touch() });
    await db.outfits.bulkPut(outfits.map(without));
    await db.entries.bulkPut(plans.map(without).filter((e) => e.pieceIds.length));
    await db.entries.bulkDelete(plans.filter((e) => e.pieceIds.length < 2).map((e) => e.id));
    await db.trips.bulkPut(trips.map((t) => ({ ...t, packing: t.packing.filter((p) => p.pieceId !== id), ...touch() })));
    return () => db.transaction('rw', db.pieces, db.outfits, db.entries, db.trips, async () => {
      await Promise.all([db.pieces.put(piece), db.outfits.bulkPut(outfits), db.entries.bulkPut(plans), db.trips.bulkPut(trips)]);
    });
  });
}

/** Returns a piece to the wardrobe and to the looks it left. */
export const bringBack = (id: string) =>
  db.transaction('rw', db.pieces, db.outfits, async () => {
    const piece = await db.pieces.get(id);
    if (!piece?.archived) return;
    const { gone, ...rest } = piece;
    await db.pieces.put({ ...rest, archived: false, ...touch() });
    await db.outfits.where('id').anyOf(gone?.looks ?? []).and((o) => !o.pieceIds.includes(id)).modify((o) => { Object.assign(o, { pieceIds: [...o.pieceIds, id] }, touch()); });
  });

/** Notes that a piece is lent out, in repair or stored, or with nothing given, that it's back. Returns a way to undo it. */
export const setAway = (id: string, away?: Away): Promise<() => Promise<unknown>> =>
  db.transaction('rw', db.pieces, async () => {
    const piece = await db.pieces.get(id);
    if (!piece) throw new Error('This piece no longer exists.');
    await db.pieces.put({ ...piece, away, ...touch() });
    return () => db.pieces.update(id, { away: piece.away, ...touch() });
  });

/** Adds something to the wishlist. It is a piece like any other, only not in the wardrobe yet. */
export const addWish = (input: PieceInput, link?: string, photos: NewPhoto[] = []) => addPiece({ ...input, archived: true, wish: { on: today(), link } }, photos);

/** Moves a wish into the wardrobe, as new from today. Returns a way to undo it. */
export const buyWish = (id: string): Promise<() => Promise<unknown>> =>
  db.transaction('rw', db.pieces, async () => {
    const piece = await db.pieces.get(id);
    if (!piece?.wish) throw new Error('This is no longer on your wishlist.');
    const { wish, ...rest } = piece;
    await db.pieces.put({ ...rest, archived: false, status: 'clean', boughtOn: today(), createdAt: Date.now(), ...touch() });
    return () => db.pieces.put({ ...piece, ...touch() });
  });

/** Decides against a wish, or puts it back on the list. */
export const passWish = (id: string, passed: boolean) =>
  db.pieces.where('id').equals(id).modify((p) => { if (p.wish) Object.assign(p, { wish: { ...p.wish, passed: passed ? today() : undefined } }, touch()); });

export const setCare = (ids: string[], status: Care) =>
  db.pieces.where('id').anyOf(ids).modify({ status, ...touch() });

export async function saveOutfit(input: OutfitInput): Promise<string> {
  return db.transaction('rw', db.outfits, async () => db.outfits.put(toOutfit(input, input.id ? await db.outfits.get(input.id) : undefined)));
}

export async function deleteOutfit(id: string) {
  await db.transaction('rw', db.outfits, db.entries, async () => {
    await db.outfits.delete(id);
    await db.entries.where('outfitId').equals(id).and((e) => e.kind === 'planned').delete();
  });
}

type Look = { outfitId: string } | { pieceIds: string[] };

async function resolve(look: Look) {
  if (!('outfitId' in look)) return { outfitId: undefined, pieceIds: [...new Set(look.pieceIds)] };
  const outfit = await db.outfits.get(look.outfitId);
  if (!outfit) throw new Error('This outfit no longer exists.');
  return { outfitId: outfit.id, pieceIds: outfit.pieceIds };
}

export async function planLook(day: Day, look: Look): Promise<string> {
  return db.transaction('rw', db.entries, db.outfits, async () => {
    const l = await resolve(look);
    const existing = (await db.entries.where('day').equals(day).toArray()).find((e) => sameLook(e, l));
    return existing?.id ?? db.entries.add({ ...stamp(), day, kind: 'planned', ...l });
  });
}

/** Logs a look as worn. A matching plan becomes the log; logging the same look twice in a day counts once. */
export async function logWear(day: Day, look: Look): Promise<string> {
  return db.transaction('rw', db.entries, db.outfits, db.pieces, db.settings, async () => {
    const l = await resolve(look);
    if (!l.pieceIds.length) throw new Error('Choose at least one piece to log.');
    const match = (await db.entries.where('day').equals(day).toArray()).find((e) => sameLook(e, l));
    if (match?.kind === 'worn') return match.id;

    const before: Record<string, Care> = {};
    const { autoCare } = await getSettings();
    if (autoCare) {
      await db.pieces.where('id').anyOf(l.pieceIds).and((p) => washedAfterWear(p.category)).modify((p) => {
        before[p.id] = p.status;
        Object.assign(p, { status: 'dirty' }, touch());
      });
    }
    return db.entries.put({ ...(match ?? stamp()), day, kind: 'worn', ...l, before, ...touch() });
  });
}

/** Removes an entry. For a worn look, pieces it made dirty go back to how they were. */
export async function removeEntry(id: string) {
  await db.transaction('rw', db.entries, db.pieces, async () => {
    const entry = await db.entries.get(id);
    if (!entry) return;
    await db.entries.delete(id);
    if (entry.kind !== 'worn' || !entry.before) return;
    for (const [pieceId, status] of Object.entries(entry.before)) {
      const later = (await db.entries.where('pieceIds').equals(pieceId).toArray())
        .filter((e) => e.kind === 'worn' && e.before && e.updatedAt >= entry.updatedAt)
        .sort((a, b) => a.updatedAt - b.updatedAt)[0];
      if (later) {
        // A later wear now follows directly on from the state before this one.
        if (later.before![pieceId] === 'dirty') {
          await db.entries.put({ ...later, before: { ...later.before, [pieceId]: status }, updatedAt: later.updatedAt + 1 });
        }
        continue;
      }
      const piece = await db.pieces.get(pieceId);
      if (piece?.status === 'dirty') await db.pieces.update(pieceId, { status, ...touch() });
    }
  });
}

export async function finishWash(pieceIds: string[]): Promise<string> {
  const ids = [...new Set(pieceIds)];
  if (!ids.length) throw new Error('Choose at least one piece to wash.');
  return db.transaction('rw', db.pieces, db.loads, async () => {
    await db.pieces.where('id').anyOf(ids).modify((p) => {
      Object.assign(p, { status: afterWash(p) }, touch());
    });
    return db.loads.add(newLoad(ids));
  });
}

export { essentials, type TripInput } from './rules';

/** Creates a trip, or changes one while keeping its day notes and packing list. */
export async function saveTrip(input: TripInput, id?: string): Promise<string> {
  return db.transaction('rw', db.trips, async () => db.trips.put(toTrip(input, id ? await db.trips.get(id) : undefined)));
}

/** Adds pieces to a packing list, skipping any already on it. */
export async function packPieces(tripId: string, pieceIds: string[]) {
  await db.transaction('rw', db.trips, db.pieces, async () => {
    const trip = await db.trips.get(tripId);
    if (!trip) throw new Error('This trip no longer exists.');
    const have = new Set(trip.packing.map((p) => p.pieceId));
    const fresh = (await db.pieces.bulkGet([...new Set(pieceIds)])).filter((p) => p && !have.has(p.id));
    if (!fresh.length) return;
    const items = fresh.map((p) => packed(p!));
    await db.trips.update(tripId, { packing: [...trip.packing, ...items], ...touch() });
  });
}

export const setPacking = (tripId: string, change: (items: PackItem[]) => PackItem[]) =>
  db.transaction('rw', db.trips, async () => {
    const trip = await db.trips.get(tripId);
    if (trip) await db.trips.update(tripId, { packing: change(trip.packing), ...touch() });
  });

/** Sets a trip day's title and note. */
export const setTripDay = (tripId: string, day: Day, patch: { title?: string; note?: string }) =>
  db.transaction('rw', db.trips, async () => {
    const trip = await db.trips.get(tripId);
    if (trip) await db.trips.update(tripId, { days: trip.days.map((d) => (d.day === day ? { ...d, ...patch } : d)), ...touch() });
  });

export const deleteTrip = (id: string) => db.trips.delete(id);

/** Empties the wardrobe here, and in the account if there is one. */
export const clearEverything = () =>
  db.transaction('rw', wardrobe(), async () => { await Promise.all(wardrobe().map((t) => t.clear())); });

/** Saves the category list. Pieces in a renamed category follow it. */
export const saveCategories = (list: { was?: string; name: string }[]) =>
  db.transaction('rw', db.pieces, db.settings, async () => {
    const seen = new Set<string>();
    const names = list.map((c) => c.name.trim().replace(/\s+/g, ' ')).filter((n) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()));
    if (!names.length) throw new Error('Keep at least one category.');
    if (names.length < list.length) throw new Error('Each category needs its own name.');
    // Read who is in what first, so swapping two names can't merge them.
    const moves = await Promise.all(list.filter((c) => c.was && c.was !== c.name.trim()).map(async (c) => ({ ids: await db.pieces.where('category').equals(c.was!).primaryKeys(), to: c.name.trim().replace(/\s+/g, ' ') })));
    for (const m of moves) for (const id of m.ids) await db.pieces.update(id, { category: m.to, updatedAt: Date.now() });
    await saveSettings({ categories: names });
  });
