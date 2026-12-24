import { daysBetween } from '../data/days';
import type { Day, Outfit, Piece } from '../data/types';
import type { Data } from './store';

export interface Recap {
  from: Day;
  to: Day;
  looks: number;
  /** Days with at least one look. */
  days: number;
  /** Longest run of days logged one after another. */
  streak: number;
  /** Different pieces worn. */
  pieces: number;
  top: { piece: Piece; n: number }[];
  outfit?: { outfit: Outfit; n: number };
  /** Named colours by share of wears, largest first. */
  colours: { name: string; share: number }[];
  /** The priced piece that now costs least per wear, once it has had a few. */
  value?: { piece: Piece; price: number; n: number; each: number };
  loads: number;
}

const tally = <T>(items: T[]) => [...items.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].sort((a, b) => b[1] - a[1]);

/** What was worn between two days, or undefined if nothing was. */
export function recap(d: Data, from: Day, to: Day, loadsSince = 0): Recap | undefined {
  const worn = d.entries.filter((e) => e.kind === 'worn' && e.day >= from && e.day <= to);
  if (!worn.length) return;
  const days = [...new Set(worn.map((e) => e.day))].sort();
  let streak = 1, run = 1;
  for (let i = 1; i < days.length; i++) { run = daysBetween(days[i - 1], days[i]) === 1 ? run + 1 : 1; streak = Math.max(streak, run); }
  const wears = tally(worn.flatMap((e) => e.pieceIds));
  const known = wears.map(([id, n]) => ({ piece: d.piece.get(id), n })).filter((x): x is { piece: Piece; n: number } => !!x.piece).sort((a, b) => b.n - a.n || a.piece.name.localeCompare(b.piece.name));
  const outfit = tally(worn.map((e) => e.outfitId).filter((id) => id !== undefined)).map(([id, n]) => ({ outfit: d.outfit.get(id), n })).find((x): x is { outfit: Outfit; n: number } => !!x.outfit);
  const named = known.filter((x) => x.piece.colour), all = named.reduce((a, x) => a + x.n, 0);
  const byColour = new Map<string, number>();
  for (const { piece, n } of named) byColour.set(piece.colour!, (byColour.get(piece.colour!) ?? 0) + n);
  const value = known.map(({ piece }) => ({ piece, price: piece.price ?? 0, n: d.wears.get(piece.id)?.count ?? 0 })).filter((x) => x.price > 0 && x.n >= 3).map((x) => ({ ...x, each: x.price / x.n })).sort((a, b) => a.each - b.each)[0];
  return {
    from: from > days[0] ? from : days[0], to, looks: worn.length, days: days.length, streak, pieces: wears.length, top: known.slice(0, 5), outfit, value,
    colours: [...byColour].map(([name, n]) => ({ name, share: n / all })).sort((a, b) => b.share - a.share).slice(0, 5),
    loads: d.loads.filter((l) => l.finishedAt >= loadsSince).length,
  };
}
