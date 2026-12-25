import { db, getSettings, saveSettings, stamp, wardrobe } from './db';
import { cared, dueWash, newLoad, newPiece, packed, sameLook, toOutfit, toTrip, washed, washEvery, wornSince, type OutfitInput, type PieceInput, type TripInput } from './rules';
import type { Away, Care, Day, Entry, Feel, Gone, PackItem, Photo } from './types';
import { today } from './days';

const touch = () => ({ updatedAt: Date.now() });

export const MAX_PHOTOS = 4;
export type NewPhoto = Pick<Photo, 'type' | 'data'>;
export type { PieceInput } from './rules';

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
    const next = { ...piece, ...patch, ...cared(piece, patch.status ?? piece.status), ...touch() };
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

/** Notes something to fix, or with nothing given, that it's done. Returns a way to undo it. */
export const setMend = (id: string, what?: string): Promise<() => Promise<unknown>> =>
  db.transaction('rw', db.pieces, async () => {
    const piece = await db.pieces.get(id), said = what?.trim();
    if (!piece) throw new Error('This piece no longer exists.');
    await db.pieces.put({ ...piece, mend: said ? { what: said, on: piece.mend?.on ?? today() } : undefined, ...touch() });
    return () => db.pieces.update(id, { mend: piece.mend, ...touch() });
  });

/** Puts pieces in a box, or with no box named, takes them out again. Returns a way to undo it. */
export const setBox = (ids: string[], box?: string): Promise<() => Promise<unknown>> =>
  db.transaction('rw', db.pieces, async () => {
    const was = await db.pieces.where('id').anyOf(ids).toArray(), where = box?.trim();
    await db.pieces.bulkPut(was.map((p) => ({ ...p, away: where === undefined ? undefined : { how: 'stored' as const, since: p.away?.how === 'stored' ? p.away.since : today(), where: where || undefined }, ...touch() })));
    return () => db.transaction('rw', db.pieces, async () => { for (const p of was) await db.pieces.update(p.id, { away: p.away, ...touch() }); });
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

/** Notes how clean pieces are. Returns a way to undo it. */
export const setCare = (ids: string[], status: Care): Promise<() => Promise<unknown>> =>
  db.transaction('rw', db.pieces, async () => {
    const was = await db.pieces.where('id').anyOf(ids).toArray();
    await db.pieces.bulkPut(was.map((p) => ({ ...p, ...cared(p, status), ...touch() })));
    return () => db.transaction('rw', db.pieces, async () => { for (const p of was) await db.pieces.update(p.id, { status: p.status, washedAt: p.washedAt, ...touch() }); });
  });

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

/** Logs a look as worn, with a photo of it if there is one. A matching plan becomes the log; logging the same look twice in a day counts once. */
export async function logWear(day: Day, look: Look, photo?: NewPhoto): Promise<string> {
  return db.transaction('rw', [db.entries, db.outfits, db.pieces, db.settings, db.snaps], async () => {
    const l = await resolve(look);
    if (!l.pieceIds.length) throw new Error('Choose at least one piece to log.');
    const match = (await db.entries.where('day').equals(day).toArray()).find((e) => sameLook(e, l));
    if (match?.kind === 'worn') { if (photo) await setSnap(match.id, photo); return match.id; }

    const pieces = await db.pieces.where('id').anyOf(l.pieceIds).toArray();
    const had = new Map(await Promise.all(pieces.map(async (p) => [p.id, (await wearsOf(p.id)).filter((e) => wornSince(p, e)).length] as const)));
    const before = dueWash(pieces, day, await getSettings(), (p) => had.get(p.id)!);
    await db.pieces.where('id').anyOf(Object.keys(before)).modify({ status: 'dirty', ...touch() });
    // Always after the last wash, even within the same moment.
    const loggedAt = Math.max(Date.now(), ...pieces.map((p) => (p.washedAt ?? 0) + 1));
    const snap = photo && (await db.snaps.add({ ...stamp(), type: photo.type, data: photo.data }));
    return db.entries.put({ ...(match ?? stamp()), day, kind: 'worn', ...l, before, loggedAt, ...(snap && { photo: snap }), ...touch() });
  });
}

/** Puts a photo with a worn look in place of any it had, or with nothing given takes it off. Returns a way to undo it. */
export const setSnap = (id: string, photo?: NewPhoto): Promise<() => Promise<unknown>> =>
  db.transaction('rw', db.entries, db.snaps, async () => {
    const entry = await db.entries.get(id);
    if (entry?.kind !== 'worn') throw new Error('This is no longer on your calendar.');
    const old = entry.photo ? await db.snaps.get(entry.photo) : undefined;
    const added = photo && (await db.snaps.add({ ...stamp(), type: photo.type, data: photo.data }));
    if (entry.photo) await db.snaps.delete(entry.photo);
    const put = (e: Entry, snap?: string) => db.entries.put({ ...e, photo: snap, ...touch() });
    await put(entry, added);
    return () => db.transaction('rw', db.entries, db.snaps, async () => {
      const now = await db.entries.get(id);
      if (!now) return;
      if (now.photo && now.photo !== entry.photo) await db.snaps.delete(now.photo);
      if (old) await db.snaps.put(old);
      await put(now, entry.photo);
    });
  });

/** Notes how a worn look was, or with nothing given forgets it. Returns a way to undo it. */
export const setFeel = (id: string, feel?: Feel): Promise<() => Promise<unknown>> =>
  db.transaction('rw', db.entries, async () => {
    const entry = await db.entries.get(id);
    if (entry?.kind !== 'worn') throw new Error('This is no longer on your calendar.');
    await db.entries.put({ ...entry, feel, ...touch() });
    return () => db.entries.update(id, { feel: entry.feel, ...touch() });
  });

const wearsOf = (pieceId: string) => db.entries.where('pieceIds').equals(pieceId).and((e) => e.kind === 'worn').toArray();
const logged = (e: Entry) => e.loggedAt ?? e.updatedAt;

/** Removes an entry. For a worn look, pieces it sent to the wash go back to how they were. */
export async function removeEntry(id: string) {
  await db.transaction('rw', db.entries, db.pieces, db.settings, db.snaps, async () => {
    const entry = await db.entries.get(id);
    if (!entry) return;
    await db.entries.delete(id);
    if (entry.photo) await db.snaps.delete(entry.photo);
    if (entry.kind !== 'worn' || !entry.before) return;
    const settings = await getSettings();
    for (const pieceId of entry.pieceIds) {
      const piece = await db.pieces.get(pieceId);
      // Washed since, so there is nothing left to undo.
      if (piece && entry.loggedAt !== undefined && !wornSince(piece, entry)) continue;
      const wears = (await wearsOf(pieceId)).filter((e) => e.before).sort((a, b) => logged(a) - logged(b));
      const every = piece ? washEvery(piece, settings) : 0, left = piece ? wears.filter((e) => wornSince(piece, e)).length : 0;
      const sent = (e: Entry) => e.before?.[pieceId] !== undefined && e.before[pieceId] !== 'dirty';
      const change = (e: Entry, status?: Care) => { const { [pieceId]: _, ...rest } = e.before!; return db.entries.put({ ...e, before: status ? { ...rest, [pieceId]: status } : rest, updatedAt: e.updatedAt + 1 }); };
      if (sent(entry)) {
        const status = entry.before[pieceId], later = wears.find((e) => e.before![pieceId] !== undefined && logged(e) >= logged(entry));
        // A later wear now follows directly on from the state before this one, if it still makes enough of them.
        if (later && (every <= 1 || left >= every)) { if (later.before![pieceId] === 'dirty') await change(later, status); continue; }
        if (later?.before![pieceId] === 'dirty') await change(later);
        if (piece?.status === 'dirty') await db.pieces.update(pieceId, { status, ...touch() });
      } else if (piece?.status === 'dirty' && every > 1 && left < every) {
        // One wear fewer, so the one that sent it to the wash no longer does.
        const last = wears.findLast((e) => sent(e) && wornSince(piece, e));
        if (!last) continue;
        await db.pieces.update(pieceId, { status: last.before![pieceId], ...touch() });
        await change(last);
      }
    }
  });
}

export async function finishWash(pieceIds: string[]): Promise<string> {
  const ids = [...new Set(pieceIds)];
  if (!ids.length) throw new Error('Choose at least one piece to wash.');
  return db.transaction('rw', db.pieces, db.loads, async () => {
    await db.pieces.where('id').anyOf(ids).modify((p) => {
      Object.assign(p, washed(p), touch());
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
    const { washAfter } = await getSettings();
    const kept = washAfter && Object.fromEntries(list.flatMap((c) => (c.was && washAfter[c.was] !== undefined ? [[c.name.trim().replace(/\s+/g, ' '), washAfter[c.was]]] : [])));
    await saveSettings({ categories: names, washAfter: kept });
  });
