import type { Day } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export const toDay = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
let zone: string | undefined;
/** Works something out as if in another time zone. The job can't wait for anything, because everyone shares this clock. */
export function inZone<T>(name: string | undefined, job: () => T): T {
  const was = zone;
  zone = name;
  try { return job(); } finally { zone = was; }
}
/** The day a moment falls on, where the person lives. */
export const dayOf = (at: number): Day => (zone ? new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(at) : toDay(new Date(at)));
export const today = (): Day => dayOf(Date.now());
/** The time zone this device is in. */
export const here = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Noon avoids daylight-saving shifts moving a date by one. */
export const fromDay = (day: Day): Date => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export const addDays = (day: Day, n: number): Day => {
  const d = fromDay(day);
  d.setDate(d.getDate() + n);
  return toDay(d);
};

export const daysBetween = (from: Day, to: Day): number =>
  Math.round((fromDay(to).getTime() - fromDay(from).getTime()) / 86_400_000);

export const weekOf = (day: Day, startsMonday = true): Day[] => {
  const dow = fromDay(day).getDay();
  const first = addDays(day, -(startsMonday ? (dow + 6) % 7 : dow));
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
};
