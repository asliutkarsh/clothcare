import { addDays, dayOf, daysBetween } from './days';
import type { Care, Day, Entry, Load, Outfit, PackItem, Piece, Row, Settings, Trip } from './types';

/** The rules of the wardrobe that need no database, so the app and the MCP server follow the same ones. */
export const defaults: Settings = {
  id: 'me', name: '', email: '', currency: 'USD', theme: 'system',
  weekStartsMonday: true, autoCare: true, weatherEdits: true, nudges: true, askFeel: true,
  categories: ['Outerwear', 'Tops', 'Bottoms', 'Dresses', 'Shoes', 'Accessories'],
  hiddenInsights: [], sample: false, updatedAt: 0,
};

export const stamp = (): Row => {
  const now = Date.now();
  return { id: crypto.randomUUID(), createdAt: now, updatedAt: now };
};

export type PieceInput = Pick<Piece, 'name' | 'category'> & Partial<Omit<Piece, 'id' | 'createdAt' | 'updatedAt' | 'photoIds'>>;
export function newPiece(input: PieceInput, photoIds: string[] = []): Piece {
  const name = input.name.trim();
  if (!name || !input.category) throw new Error('A piece needs a name and a category.');
  return { status: 'clean', favourite: false, tags: [], needsPress: false, archived: false, ...input, ...stamp(), name, photoIds };
}

export type OutfitInput = Pick<Outfit, 'name' | 'pieceIds'> & Partial<Outfit>;
/** A new look, or `old` with changes. */
export function toOutfit(input: OutfitInput, old?: Outfit): Outfit {
  const name = input.name.trim();
  if (!input.draft && (!name || !input.pieceIds.length)) throw new Error('An outfit needs a name and at least one piece.');
  const base = old ?? stamp();
  return { tags: [], favourite: false, draft: false, ...base, ...input, id: input.id ?? base.id, name, pieceIds: [...new Set(input.pieceIds)], updatedAt: Date.now() };
}

export interface Look { outfitId?: string; pieceIds: string[] }
export const sameLook = (e: Entry, l: Look) =>
  l.outfitId ? e.outfitId === l.outfitId
    : !e.outfitId && e.pieceIds.length === l.pieceIds.length && l.pieceIds.every((p) => e.pieceIds.includes(p));

/** Wears before a wash when nobody has said. Shoes, coats and bags wait until someone puts them in. */
export const usualWash = (category: string) => (/shoe|boot|sneaker|outer|coat|jacket|access|bag|belt|scar|hat|jewel|watch/i.test(category) ? 0 : 1);
export const categoryWash = (category: string, s: Pick<Settings, 'washAfter'>) => s.washAfter?.[category] ?? usualWash(category);
/** How many wears a piece gets before it goes to the wash. 0 means it only goes when someone puts it there. */
export const washEvery = (p: Pick<Piece, 'category' | 'washEvery'>, s: Pick<Settings, 'washAfter'>) => p.washEvery ?? categoryWash(p.category, s);

/** Whether a wear came after the piece's last wash. Wears logged before versions kept count were settled at the time. */
export const wornSince = (p: Piece, e: Pick<Entry, 'day' | 'loggedAt'>) => e.loggedAt !== undefined && (!p.washedAt || (e.loggedAt > p.washedAt && e.day >= dayOf(p.washedAt)));

/** What a wear does to the pieces in it: the ones that now need a wash, with how each was before. `had` counts the wears since the last wash. */
export function dueWash(pieces: Piece[], day: Day, s: Settings, had: (p: Piece) => number): Record<string, Care> {
  if (!s.autoCare) return {};
  return Object.fromEntries(pieces.filter((p) => {
    const every = washEvery(p, s), counts = !p.washedAt || day >= dayOf(p.washedAt);
    return every > 0 && (p.status === 'dirty' || (counts && had(p) + 1 >= every));
  }).map((p) => [p.id, p.status]));
}

/** A new care status. Anything that stops being dirty has been washed. */
export const cared = (p: Piece, status: Care): Pick<Piece, 'status' | 'washedAt'> => ({ status, washedAt: p.status === 'dirty' && status !== 'dirty' ? Date.now() : p.washedAt });
export const washed = (p: Piece): Pick<Piece, 'status' | 'washedAt'> => ({ status: p.needsPress ? 'press' : 'clean', washedAt: Date.now() });

const LITRES_PER_PIECE = 12;
export const newLoad = (pieceIds: string[]): Load => ({ ...stamp(), pieceIds, litres: pieceIds.length * LITRES_PER_PIECE, finishedAt: Date.now() });

const tripDays = (start: Day, end: Day, old: Trip['days'] = []) =>
  Array.from({ length: daysBetween(start, end) + 1 }, (_, i) => {
    const day = addDays(start, i);
    return old.find((d) => d.day === day) ?? { day };
  });

export type TripInput = Pick<Trip, 'name' | 'city' | 'start' | 'end'> & Partial<Pick<Trip, 'place' | 'packing'>>;
/** A new trip, or `old` with changes, keeping its day notes and packing list. */
export function toTrip(input: TripInput, old?: Trip): Trip {
  const nights = daysBetween(input.start, input.end);
  if (!input.city.trim()) throw new Error('Where are you going?');
  if (!(nights >= 0)) throw new Error('The trip ends before it starts.');
  if (nights > 365) throw new Error('Trips can be up to a year long.');
  return { packing: [], ...(old ?? stamp()), ...input, days: tripDays(input.start, input.end, old?.days), updatedAt: Date.now() };
}
export const packed = (p: Piece): PackItem => ({ id: crypto.randomUUID(), label: p.name, detail: p.category, pieceId: p.id, packed: false });

/** Everyday things to bring, sized to the trip. */
export function essentials(nights: number, rain: boolean): PackItem[] {
  const n = Math.min(nights + 1, 8);
  const list = [`Underwear ×${n}`, `Socks ×${n}`, 'Sleepwear', 'Toiletries', 'Phone charger', 'Passport or ID', ...(rain ? ['Umbrella'] : [])];
  return list.map((label) => ({ id: crypto.randomUUID(), label, packed: false }));
}
