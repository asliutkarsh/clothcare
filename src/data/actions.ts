import { db, getSettings, stamp } from './db';
import type { Care, Day, Entry, Outfit, Photo, Piece, Trip } from './types';
import { addDays, daysBetween } from './days';

const touch = () => ({ updatedAt: Date.now() });
const LITRES_PER_PIECE = 12;

export type PieceInput = Pick<Piece, 'name' | 'category'> & Partial<Omit<Piece, 'id' | 'createdAt' | 'updatedAt' | 'photoId'>>;

export async function addPiece(input: PieceInput, photo?: Pick<Photo, 'type' | 'data'>): Promise<string> {
  const name = input.name.trim();
  if (!name || !input.category) throw new Error('A piece needs a name and a category.');
  return db.transaction('rw', db.pieces, db.photos, async () => {
    const photoId = photo && (await db.photos.add({ ...stamp(), ...photo }));
    return db.pieces.add({
      status: 'clean', favourite: false, tags: [], needsPress: false, archived: false,
      ...input, ...stamp(), name, photoId,
    });
  });
}

export async function updatePiece(id: string, patch: Partial<PieceInput>, photo?: Pick<Photo, 'type' | 'data'> | null) {
  await db.transaction('rw', db.pieces, db.photos, async () => {
    const piece = await db.pieces.get(id);
    if (!piece) throw new Error('This piece no longer exists.');
    let { photoId } = piece;
    if (photo !== undefined) {
      if (photoId) await db.photos.delete(photoId);
      photoId = photo ? await db.photos.add({ ...stamp(), ...photo }) : undefined;
    }
    await db.pieces.put({ ...piece, ...patch, photoId, ...touch() });
  });
}

/** Removes the piece and its photo, and takes it out of outfits, plans and packing lists. History stays. */
export async function deletePiece(id: string) {
  await db.transaction('rw', db.pieces, db.photos, db.outfits, db.entries, db.trips, async () => {
    const piece = await db.pieces.get(id);
    if (!piece) return;
    if (piece.photoId) await db.photos.delete(piece.photoId);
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

export const setCare = (ids: string[], status: Care) =>
  db.pieces.where('id').anyOf(ids).modify({ status, ...touch() });

export async function saveOutfit(input: Pick<Outfit, 'name' | 'pieceIds'> & Partial<Outfit>): Promise<string> {
  const name = input.name.trim();
  if (!input.draft && (!name || !input.pieceIds.length)) throw new Error('An outfit needs a name and at least one piece.');
  return db.transaction('rw', db.outfits, async () => {
    const old = input.id ? await db.outfits.get(input.id) : undefined;
    return db.outfits.put({
      tags: [], favourite: false, draft: false, ...stamp(), ...old, ...input, name,
      pieceIds: [...new Set(input.pieceIds)], ...touch(),
    });
  });
}

export async function deleteOutfit(id: string) {
  await db.transaction('rw', db.outfits, db.entries, db.trips, async () => {
    await db.outfits.delete(id);
    await db.entries.where('outfitId').equals(id).and((e) => e.kind === 'planned').delete();
    await db.trips.toCollection().modify((t) => {
      if (t.days.some((d) => d.outfitId === id))
        Object.assign(t, { days: t.days.map((d) => (d.outfitId === id ? { ...d, outfitId: undefined } : d)) }, touch());
    });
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
      await db.pieces.where('id').anyOf(l.pieceIds).modify((p) => {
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
          await db.entries.put({ ...later, before: { ...later.before, [pieceId]: status } });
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

export async function addTrip(input: Pick<Trip, 'name' | 'city' | 'start' | 'end'>): Promise<string> {
  const nights = daysBetween(input.start, input.end);
  if (!input.city.trim()) throw new Error('Where are you going?');
  if (!(nights >= 0)) throw new Error('The trip ends before it starts.');
  if (nights > 365) throw new Error('Trips can be up to a year long.');
  return db.trips.add({
    ...input, ...stamp(), packing: [],
    days: Array.from({ length: nights + 1 }, (_, i) => ({ day: addDays(input.start, i) })),
  });
}
