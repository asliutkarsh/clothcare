import type { Day } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export const toDay = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = (): Day => toDay(new Date());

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
