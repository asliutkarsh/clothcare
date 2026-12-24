import { daysBetween, today } from '../data/days';
import type { Entry, Outfit, Piece } from '../data/types';
import { lookPieces, type Data } from './store';

export interface TodayLook { kind: 'worn' | 'planned' | 'suggested'; outfit?: Outfit; entry?: Entry; pieces: Piece[] }

const warm = (pieces: Piece[]) => pieces.some((p) => /outer|coat|jacket/i.test(p.category));

/** What to show for today: what was worn, else what is planned, else the best saved look that is ready to wear. */
export function todayLook(d: Data, temp?: number): TodayLook | undefined {
  const now = d.byDay.get(today()) ?? [];
  const entry = now.findLast((e) => e.kind === 'planned') ?? now.findLast((e) => e.kind === 'worn');
  if (entry) return { kind: entry.kind, entry, outfit: d.outfit.get(entry.outfitId ?? ''), pieces: lookPieces(entry.pieceIds, d) };
  const score = (o: Outfit) => {
    const pieces = lookPieces(o.pieceIds, d);
    if (o.draft || !pieces.length || pieces.some((p) => p.status === 'dirty' || p.archived)) return -1;
    const last = d.looks.get(o.id)?.last;
    let s = Math.min(60, last ? daysBetween(last, today()) : 45) + (o.favourite ? 15 : 0) - pieces.filter((p) => p.status === 'press').length * 8;
    if (temp !== undefined && d.settings.weatherEdits) s += temp < 13 === warm(pieces) || (temp >= 13 && temp < 19) ? 40 : 0;
    return s;
  };
  const best = d.outfits.map((o) => ({ o, s: score(o) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s)[0]?.o;
  return best && { kind: 'suggested', outfit: best, pieces: lookPieces(best.pieceIds, d) };
}
