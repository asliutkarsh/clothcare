import { washEvery } from '../data/rules';
import { addDays, daysBetween, today } from '../data/days';
import type { Day, Entry, Outfit, Piece } from '../data/types';
import { lookPieces, type Data } from '../data/shape';
import { fits, taste } from './feel';
import { daytime, type Forecast } from './forecast';

export interface TodayLook { kind: 'worn' | 'planned' | 'suggested'; outfit?: Outfit; entry?: Entry; pieces: Piece[] }

const warm = (pieces: Piece[]) => pieces.some((p) => /outer|coat|jacket/i.test(p.category));

/** What to show for today: what was worn, else what is planned, else the best saved look that is ready to wear. */
export function todayLook(d: Data, real?: number): TodayLook | undefined {
  const t = taste(d), temp = real === undefined ? undefined : real + t.lean;
  const now = d.byDay.get(today()) ?? [];
  const entry = now.findLast((e) => e.kind === 'planned') ?? now.findLast((e) => e.kind === 'worn');
  if (entry) return { kind: entry.kind, entry, outfit: d.outfit.get(entry.outfitId ?? ''), pieces: lookPieces(entry.pieceIds, d) };
  const score = (o: Outfit) => {
    const pieces = lookPieces(o.pieceIds, d);
    if (o.draft || !pieces.length || pieces.some((p) => p.status === 'dirty' || p.archived || p.away || p.mend)) return -1;
    const last = d.looks.get(o.id)?.last;
    let s = Math.min(60, last ? daysBetween(last, today()) : 45) + (o.favourite ? 15 : 0) - pieces.filter((p) => p.status === 'press').length * 8 + fits(t, pieces, real);
    if (temp !== undefined && d.settings.weatherEdits) s += temp < 13 === warm(pieces) || (temp >= 13 && temp < 19) ? 40 : 0;
    // Something they didn't like is still better than nothing at all.
    return Math.max(0, s);
  };
  const best = d.outfits.map((o) => ({ o, s: score(o) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s)[0]?.o;
  return best && { kind: 'suggested', outfit: best, pieces: lookPieces(best.pieceIds, d) };
}

export interface PlannedDay { day: Day; outfit?: Outfit; taken?: Entry }

/**
 * A saved look for each open day. No look comes back within the week, clothes get a rest between wears, and coats follow the forecast.
 * `not` holds looks the person has already turned down for a day. A day is left open when nothing suits it.
 */
export function planWeek(d: Data, days: Day[], forecast?: Forecast, not: Record<Day, string[]> = {}): PlannedDay[] {
  const saved = d.outfits.filter((o) => !o.draft && o.pieceIds.some((id) => d.piece.has(id)));
  // Everything already worn or planned around these days counts, including what this plan adds as it goes.
  const around: { day: Day; outfitId?: string; pieceIds: string[] }[] = d.entries.filter((e) => e.day >= addDays(days[0], -7) && e.day <= addDays(days.at(-1)!, 7));
  const out: PlannedDay[] = [], t = taste(d);
  for (const day of days) {
    const taken = d.byDay.get(day)?.at(-1);
    if (taken) { out.push({ day, taken }); continue; }
    const w = forecast?.days[day], real = w && daytime(w), temp = real === undefined ? undefined : real + t.lean;
    const near = (n: number) => around.filter((e) => Math.abs(daysBetween(e.day, day)) <= n);
    const score = (o: Outfit) => {
      const pieces = lookPieces(o.pieceIds, d), gap = daysBetween(today(), day);
      if (not[day]?.includes(o.id) || near(6).some((e) => e.outfitId === o.id)) return -1;
      if (gap < 2 && pieces.some((p) => p.status === 'dirty')) return -1;
      if (pieces.some((p) => p.mend)) return -1;
      if (pieces.some((p) => p.away && !(p.away.back && p.away.back <= day))) return -1;
      const last = d.looks.get(o.id)?.last;
      let s = 100 + Math.min(50, last ? daysBetween(last, day) : 35) + (o.favourite ? 10 : 0) + fits(t, pieces, real);
      s -= pieces.filter((p) => washEvery(p, d.settings) === 1 && near(2).some((e) => e.pieceIds.includes(p.id))).length * 30;
      s -= pieces.filter((p) => near(1).some((e) => e.pieceIds.includes(p.id))).length * 6;
      if (temp !== undefined && d.settings.weatherEdits) s += temp < 13 === warm(pieces) || (temp >= 13 && temp < 19) ? 30 : 0;
      return s;
    };
    const outfit = saved.map((o) => ({ o, s: score(o) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s)[0]?.o;
    if (outfit) around.push({ day, outfitId: outfit.id, pieceIds: outfit.pieceIds });
    out.push({ day, outfit });
  }
  return out;
}
