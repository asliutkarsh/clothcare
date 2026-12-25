import { addDays, daysBetween, fromDay, toDay } from './days';
import { slotOf } from '../lib/mix';
import type { Data } from './shape';
import type { Challenge, Day, Entry, Piece } from './types';

/** How many days or pieces it takes, and how long there is. There are always a few days to spare. */
export const games: Record<Challenge['kind'], { target: number; days: number }> = { ten: { target: 10, days: 14 }, fresh: { target: 7, days: 9 }, forgotten: { target: 5, days: 21 } };

export interface Mark { day: Day; state: 'done' | 'off' | 'none' | 'ahead'; /** The pieces that kept a day from counting. */ because: Piece[] }
export interface Progress { got: number; target: number; end: Day; left: number; marks: Mark[]; worn: Set<string>; won: boolean; over: boolean }

const worn = (d: Data, day: Day) => (d.byDay.get(day) ?? []).filter((e) => e.kind === 'worn');

export function progress(c: Challenge, d: Data, now: Day): Progress {
  const { target, days } = games[c.kind], end = addDays(c.start, days - 1), used = new Set<string>(), hit = new Set<string>(), marks: Mark[] = [];
  let got = 0;
  for (let i = 0; i < days; i++) {
    const day = addDays(c.start, i), ids = [...new Set(worn(d, day).flatMap((e) => e.pieceIds))];
    if (day > now) { marks.push({ day, state: 'ahead', because: [] }); continue; }
    const pieces = ids.map((id) => d.piece.get(id)).filter((p) => p !== undefined);
    // Shoes, coats and accessories come back every day for most people, so repeating those is fine.
    const because = c.kind === 'ten' ? pieces.filter((p) => slotOf(p) !== 'extra' && !c.pieceIds.includes(p.id))
      : c.kind === 'fresh' ? pieces.filter((p) => used.has(p.id) && !['shoes', 'layer', 'extra'].includes(slotOf(p) ?? 'top')) : [];
    const back = ids.filter((id) => c.pieceIds.includes(id) && !hit.has(id));
    for (const id of ids) used.add(id);
    const done = got < target && ids.length > 0 && (c.kind === 'forgotten' ? back.length > 0 : !because.length);
    for (const id of back) hit.add(id);
    if (done) got = c.kind === 'forgotten' ? hit.size : got + 1;
    marks.push({ day, state: done ? 'done' : ids.length ? 'off' : 'none', because });
  }
  const goal = c.kind === 'forgotten' ? Math.min(target, c.pieceIds.length) : target, won = got >= goal;
  return { got: Math.min(got, goal), target: goal, end, left: Math.max(0, daysBetween(now, end) + 1), marks, worn: hit, won, over: !won && now > end };
}

/** Owned a while and not worn lately, the longest first. `now` itself doesn't count, so wearing one today doesn't change today's answer. */
export function forgotten(d: Data, now: Day, days = 30): { piece: Piece; last?: Day }[] {
  const last = new Map<string, Day>();
  for (const e of d.entries) if (e.kind === 'worn' && e.day < now) for (const id of e.pieceIds) last.set(id, e.day);
  const old = fromDay(addDays(now, -14)).getTime(), since = addDays(now, -days);
  return d.home.filter((p) => { const l = last.get(p.id); return l ? l < since : p.createdAt < old; }).map((piece) => ({ piece, last: last.get(piece.id) }))
    .sort((a, b) => (a.last ?? '').localeCompare(b.last ?? '') || a.piece.createdAt - b.piece.createdAt || a.piece.id.localeCompare(b.piece.id));
}

/** One forgotten piece a day, the same one all day. Something in the wash isn't fair to ask for. */
export function dare(d: Data, now: Day): { piece: Piece; last?: Day; done: boolean } | undefined {
  const today = new Set(worn(d, now).flatMap((e) => e.pieceIds));
  const list = forgotten(d, now).filter(({ piece: p }) => (p.status !== 'dirty' && !p.mend) || today.has(p.id)).slice(0, 12);
  const pick = list[(daysBetween('2026-01-01', now) * 5 % list.length + list.length) % list.length];
  return pick && { ...pick, done: today.has(pick.piece.id) };
}

/** What they wore on this day before: in the last years, or a month or six ago if there's a photo of it. */
export function onThisDay(d: Data, now: Day): { entry: Entry; ago: string } | undefined {
  const at = (day: Day, photo: boolean) => { const all = worn(d, day); return all.findLast((e) => e.photo) ?? (photo ? undefined : all.at(-1)); };
  const years = Array.from({ length: 10 }, (_, i) => i + 1).map((n) => ({ n, entry: at(`${Number(now.slice(0, 4)) - n}${now.slice(4)}`, false) })).filter((x) => x.entry);
  const best = years.find((x) => x.entry!.photo) ?? years[0];
  if (best) return { entry: best.entry!, ago: best.n === 1 ? 'A year ago today' : `${best.n} years ago today` };
  for (const [n, ago] of [[6, 'Six months ago today'], [1, 'A month ago today']] as const) {
    const then = fromDay(now), date = then.getDate();
    then.setMonth(then.getMonth() - n);
    const entry = then.getDate() === date ? at(toDay(then), true) : undefined;
    if (entry) return { entry, ago };
  }
  return undefined;
}
