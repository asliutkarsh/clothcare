import { addDays } from '../data/days';
import type { Data } from '../data/shape';
import type { Day, Entry } from '../data/types';
import { colours } from './colours';
import { quiet, slotOf, type Slot } from './mix';

export interface YearDay { day: Day; /** Up to three colours of what was worn, as named, from the top down. */ colours: string[]; entry?: Entry }
export interface Year { days: YearDay[]; dressed: number; /** Days each colour was worn, most first. */ top: { name: string; days: number }[]; /** The month with the most days in a strong colour. */ bright?: { month: string; days: number } }

const from: Slot[] = ['dress', 'layer', 'top', 'bottom', 'shoes', 'extra'];
/** A stretch of days in the colours that were worn. */
export function yearIn(d: Data, start: Day, end: Day): Year {
  const days: YearDay[] = [], tally = new Map<string, number>(), months = new Map<string, number>();
  for (let day = start; day <= end; day = addDays(day, 1)) {
    const entry = d.byDay.get(day)?.findLast((e) => e.kind === 'worn');
    const pieces = (entry?.pieceIds ?? []).map((id) => d.piece.get(id)).filter((p) => p !== undefined).sort((a, b) => from.indexOf(slotOf(a) ?? 'extra') - from.indexOf(slotOf(b) ?? 'extra'));
    const worn = [...new Set(pieces.map((p) => p.colour).filter((c) => c !== undefined && c in colours) as string[])];
    days.push({ day, colours: worn.slice(0, 3), entry });
    for (const c of worn) tally.set(c, (tally.get(c) ?? 0) + 1);
    if (worn.some((c) => !quiet.has(c))) months.set(day.slice(0, 7), (months.get(day.slice(0, 7)) ?? 0) + 1);
  }
  const bright = [...months].sort((a, b) => b[1] - a[1])[0];
  return { days, dressed: days.filter((x) => x.colours.length).length, top: [...tally].map(([name, n]) => ({ name, days: n })).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name)), bright: bright && { month: bright[0], days: bright[1] } };
}
/** The stretches there is something to show for: the last twelve months, then each calendar year. */
export function spans(d: Data, now: Day): { key: string; label: string; start: Day; end: Day }[] {
  const years = [...new Set(d.entries.filter((e) => e.kind === 'worn').map((e) => e.day.slice(0, 4)))].sort().reverse();
  const first = addDays(`${+now.slice(0, 4) - 1}-${now.slice(5, 7)}-01`, 0);
  const next = new Date(`${first}T12:00`); next.setMonth(next.getMonth() + 1);
  const start = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`;
  return [{ key: '12', label: '12 months', start, end: now }, ...years.map((y) => ({ key: y, label: y, start: `${y}-01-01`, end: `${y}-12-31` }))];
}
