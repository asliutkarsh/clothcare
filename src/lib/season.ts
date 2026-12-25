import { addDays, daysBetween, today } from '../data/days';
import type { Data } from '../data/shape';
import type { Day, Piece, Place } from '../data/types';
import type { Forecast } from './forecast';
import { plural } from './format';
import { warmth } from './mix';

export type Turn = 'warm' | 'cold';
export const other = (t: Turn): Turn => (t === 'warm' ? 'cold' : 'warm');

const south = (place?: Place) => (place ? place.lat < 0 : /^(Australia|Antarctica)\/|Auckland|Johannesburg|Harare|Maputo|Sao_Paulo|Buenos_Aires|Santiago|Montevideo|Asuncion|La_Paz|Lima/.test(Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''));
/** Which way the weather is going: by the days ahead where they say it clearly, by the time of year where they don't. */
export function turning(day: Day, place?: Place, f?: Forecast): Turn {
  const next = Object.entries(f?.days ?? {}).filter(([x]) => x >= day && x < addDays(day, 10)).map(([, w]) => w.max);
  const high = next.length > 3 ? next.reduce((a, b) => a + b, 0) / next.length : undefined;
  if (high !== undefined && high <= 13) return 'cold';
  if (high !== undefined && high >= 21) return 'warm';
  const m = Number(day.slice(5, 7)), cold = m >= 9 || m <= 2;
  return cold !== south(place) ? 'cold' : 'warm';
}

export interface Swap {
  /** Wrong for the season, and not needed soon. */
  pack: Piece[];
  /** In a box, and right for the season. */
  out: Piece[];
  /** Kept out although it's the wrong season, because it's planned or packed for a trip. */
  soon: Piece[];
}
export function swap(d: Data, to: Turn, day: Day = today()): Swap {
  const off = to === 'cold' ? 1 : 3, until = addDays(day, 14);
  const needed = new Set([...d.entries.filter((e) => e.kind === 'planned' && e.day >= day && e.day <= until).flatMap((e) => e.pieceIds), ...d.trips.filter((t) => t.end >= day && t.start <= addDays(day, 42)).flatMap((t) => t.packing.flatMap((p) => p.pieceId ?? []))]);
  const wrong = d.home.filter((p) => warmth(p) === off);
  return { pack: wrong.filter((p) => !needed.has(p.id)), soon: wrong.filter((p) => needed.has(p.id)), out: d.pieces.filter((p) => p.away?.how === 'stored' && warmth(p) === 4 - off) };
}

/** "3 pieces to bring out, 4 to pack away" */
export const swapText = ({ out, pack }: Swap) => [out.length && `${plural(out.length, 'piece')} to bring out`, pack.length && `${out.length ? pack.length : plural(pack.length, 'piece')} to pack away`].filter(Boolean).join(', ');

export const LOOSE = 'No box noted';
export interface Box { name: string; pieces: Piece[] }
/** Everything in storage by the place it's in, the fullest first and what has no place last. */
export function boxes(d: Data): Box[] {
  const by = new Map<string, Box>();
  for (const p of d.pieces) if (p.away?.how === 'stored') {
    const name = p.away.where?.trim() || LOOSE, key = name.toLowerCase();
    by.set(key, { name: by.get(key)?.name ?? name, pieces: [...(by.get(key)?.pieces ?? []), p] });
  }
  return [...by.values()].sort((a, b) => +(a.name === LOOSE) - +(b.name === LOOSE) || b.pieces.length - a.pieces.length || a.name.localeCompare(b.name));
}

/** Whether it's worth bringing up: the season has turned since the last swap, and there is something to do. */
export function swapDue(d: Data, f?: Forecast, day: Day = today()): { to: Turn; swap: Swap } | undefined {
  const to = turning(day, d.settings.place, f), had = d.settings.swapped;
  // A cold week in May isn't a new winter, so it waits a while after the last one.
  if (had && (had.to === to ? daysBetween(had.on, day) < 240 : daysBetween(had.on, day) < 45)) return undefined;
  const s = swap(d, to, day);
  return s.out.length >= 1 && s.out.length + s.pack.length >= 3 || s.pack.length >= 5 ? { to, swap: s } : undefined;
}
