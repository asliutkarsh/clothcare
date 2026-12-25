import { addDays, fromDay } from './days';
import { wornSince } from './rules';
import type { Day, Entry, Piece } from './types';

export interface Wear { count: number; last?: Day }

export function wearsByPiece(entries: Entry[]): Map<string, Wear> {
  const map = new Map<string, Wear>();
  for (const e of entries) {
    if (e.kind !== 'worn') continue;
    for (const id of e.pieceIds) {
      const w = map.get(id) ?? { count: 0 };
      map.set(id, { count: w.count + 1, last: !w.last || e.day > w.last ? e.day : w.last });
    }
  }
  return map;
}

/** Wears each piece has had since its last wash. */
export function wearsSinceWash(entries: Entry[], piece: Map<string, Piece>): Map<string, number> {
  const map = new Map<string, number>();
  for (const e of entries) {
    if (e.kind !== 'worn' || e.loggedAt === undefined) continue;
    for (const id of e.pieceIds) { const p = piece.get(id); if (p && wornSince(p, e)) map.set(id, (map.get(id) ?? 0) + 1); }
  }
  return map;
}

/** Price spread over wears. An unworn piece has cost its full price so far. */
export const costPerWear = (price: number | undefined, wears: number): number | undefined =>
  price === undefined ? undefined : price / Math.max(1, wears);

/** What was spent on clothes in a month, given as YYYY-MM. */
export const spentIn = (month: string, pieces: Iterable<Piece>) => [...pieces].reduce((sum, p) => sum + (!p.wish && p.boughtOn?.startsWith(month) ? p.price ?? 0 : 0), 0);

/** What one wear of a look costs, from the pieces that have a price. */
export function lookCost(pieces: Piece[], wears: Map<string, Wear>): number | undefined {
  const costs = pieces.map((p) => costPerWear(p.price, wears.get(p.id)?.count ?? 0)).filter((c) => c !== undefined);
  return costs.length ? costs.reduce((a, b) => a + b, 0) : undefined;
}

/** Share of the active wardrobe worn in the past year, and the pieces that were not. Pieces added in the last 60 days get time to be worn first, and pieces that are away can't be worn. */
export function health(pieces: Piece[], wears: Map<string, Wear>, now: Day) {
  const since = addDays(now, -365);
  const active = pieces.filter((p) => !p.archived && !p.away);
  const fresh = fromDay(addDays(now, -60)).getTime();
  const unworn = active.filter((p) => (wears.get(p.id)?.last ?? '') < since && p.createdAt < fresh);
  return { percent: active.length ? Math.round((1 - unworn.length / active.length) * 100) : 100, unworn };
}
