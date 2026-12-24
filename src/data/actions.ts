import { db, getSettings, saveSettings, stamp, wardrobe } from './db';
import type { Away, Care, Day, Entry, Gone, Outfit, PackItem, Photo, Piece, Trip } from './types';
import { addDays, daysBetween, today } from './days';

const touch = () => ({ updatedAt: Date.now() });
const LITRES_PER_PIECE = 12;

export const MAX_PHOTOS = 4;
export type NewPhoto = Pick<Photo, 'type' | 'data'>;
export type PieceInput = Pick<Piece, 'name' | 'category'> & Partial<Omit<Piece, 'id' | 'createdAt' | 'updatedAt' | 'photoIds'>>;

const storePhotos = (photos: (string | NewPhoto)[]) =>
  Promise.all(photos.slice(0, MAX_PHOTOS).map((p) => (typeof p === 'string' ? p : db.photos.add({ ...stamp(), ...p }))));

export async function addPiece(input: PieceInput, photos: NewPhoto[] = []): Promise<string> {
  const name = input.name.trim();
  if (!name || !input.category) throw new Error('A piece needs a name and a category.');
  return db.transaction('rw', db.pieces, db.photos, async () => db.pieces.add({
    status: 'clean', favourite: false, tags: [], needsPress: false, archived: false,
    ...input, ...stamp(), name, photoIds: await storePhotos(photos),
  }));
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

export async function saveOutfit(input: Pick<Outfit, 'name' | 'pieceIds'> & Partial<Outfit>): Promise<string> {
  const name = input.name.trim();
  if (!input.draft && (!name || !input.pieceIds.length)) throw new Error('An outfit needs a name and at least one piece.');
  return db.transaction('rw', db.outfits, async () => {
    const old = input.id ? await db.outfits.get(input.id) : undefined;
    const base = old ?? stamp();
    return db.outfits.put({
      tags: [], favourite: false, draft: false, ...base, ...input, id: input.id ?? base.id, name,
      pieceIds: [...new Set(input.pieceIds)], ...touch(),
    });
  });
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

const sameLook = (e: Entry, l: { outfitId?: string; pieceIds: string[] }) =>
  l.outfitId ? e.outfitId === l.outfitId
    : !e.outfitId && e.pieceIds.length === l.pieceIds.length && l.pieceIds.every((p) => e.pieceIds.includes(p));

export async function planLook(day: Day, look: Look): Promise<string> {
  return db.transaction('rw', db.entries, db.outfits, async () => {
    const l = await resolve(look);
    const existing = (await db.entries.where('day').equals(day).toArray()).find((e) => sameLook(e, l));
    return existing?.id ?? db.entries.add({ ...stamp(), day, kind: 'planned', ...l });
  });
}

/** Shoes, coats and bags aren't washed after every wear, so logging leaves them as they are. */
export const washedAfterWear = (category: string) => !/shoe|boot|sneaker|outer|coat|jacket|access|bag|belt|scar|hat|jewel|watch/i.test(category);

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
      Object.assign(p, { status: p.needsPress ? 'press' : 'clean' }, touch());
    });
    return db.loads.add({ ...stamp(), pieceIds: ids, litres: ids.length * LITRES_PER_PIECE, finishedAt: Date.now() });
  });
}

const tripDays = (start: Day, end: Day, old: Trip['days'] = []) =>
  Array.from({ length: daysBetween(start, end) + 1 }, (_, i) => {
    const day = addDays(start, i);
    return old.find((d) => d.day === day) ?? { day };
  });

export type TripInput = Pick<Trip, 'name' | 'city' | 'start' | 'end'> & Partial<Pick<Trip, 'place' | 'packing'>>;

/** Creates a trip, or changes one while keeping its day notes and packing list. */
export async function saveTrip(input: TripInput, id?: string): Promise<string> {
  const nights = daysBetween(input.start, input.end);
  if (!input.city.trim()) throw new Error('Where are you going?');
  if (!(nights >= 0)) throw new Error('The trip ends before it starts.');
  if (nights > 365) throw new Error('Trips can be up to a year long.');
  return db.transaction('rw', db.trips, async () => {
    const old = id ? await db.trips.get(id) : undefined;
    return db.trips.put({ packing: [], ...(old ?? stamp()), ...input, days: tripDays(input.start, input.end, old?.days), ...touch() });
  });
}

/** Everyday things to bring, sized to the trip. */
export function essentials(nights: number, rain: boolean): PackItem[] {
  const n = Math.min(nights + 1, 8);
  const list = [`Underwear ×${n}`, `Socks ×${n}`, 'Sleepwear', 'Toiletries', 'Phone charger', 'Passport or ID', ...(rain ? ['Umbrella'] : [])];
  return list.map((label) => ({ id: crypto.randomUUID(), label, packed: false }));
}

/** Adds pieces to a packing list, skipping any already on it. */
export async function packPieces(tripId: string, pieceIds: string[]) {
  await db.transaction('rw', db.trips, db.pieces, async () => {
    const trip = await db.trips.get(tripId);
    if (!trip) throw new Error('This trip no longer exists.');
    const have = new Set(trip.packing.map((p) => p.pieceId));
    const fresh = (await db.pieces.bulkGet([...new Set(pieceIds)])).filter((p) => p && !have.has(p.id));
    if (!fresh.length) return;
    const items = fresh.map((p) => ({ id: crypto.randomUUID(), label: p!.name, detail: p!.category, pieceId: p!.id, packed: false }));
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
