import { addDays } from '../data/days';
import type { Day } from '../data/types';
import type { Forecast } from './forecast';

export interface DryDay { day: Day; /** 2 is a good day to hang the wash out, 1 will do, 0 is better inside. */ good: 0 | 1 | 2; why: string; code: number; max: number }

/** How the coming days are for drying outside. */
export function dryDays(f: Forecast, from: Day, count = 6): DryDay[] {
  const out: DryDay[] = [];
  for (let i = 0; i < count; i++) {
    const day = addDays(from, i), w = f.days[day];
    if (!w) continue;
    // Forecasts kept from before this was asked for don't have it, so warmth and sun stand in.
    const power = w.dry ?? (w.code <= 2 ? w.max / 8 : w.max / 14), wet = w.rain >= 50 || w.code >= 61;
    const good = wet || w.max < 3 || power < 1 ? 0 : power >= 2.5 && w.rain < 30 ? 2 : 1;
    const why = wet ? 'Rain likely' : w.max < 3 ? 'Too cold' : good === 0 ? 'Damp and still' : good === 1 ? (w.rain >= 30 ? 'Could rain' : 'Slow, but fine') : (w.wind ?? 0) >= 18 ? 'Dry and breezy' : 'Dry';
    out.push({ day, good, why, code: w.code, max: w.max });
  }
  return out;
}
/** The first really good day, or else the first that will do. */
export const bestDry = (days: DryDay[]) => days.find((x) => x.good === 2) ?? days.find((x) => x.good === 1);
