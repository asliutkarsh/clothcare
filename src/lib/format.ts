import { addDays, daysBetween, fromDay, today } from '../data/days';
import type { Away, Day, Entry, Outfit, Piece } from '../data/types';

const fmt = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-GB', o);
  return (d: Day) => f.format(fromDay(d));
};
export const dayMonth = fmt({ day: 'numeric', month: 'short' });
export const dayMonthYear = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
export const monthName = fmt({ month: 'long' });
export const monthYear = fmt({ month: 'long', year: 'numeric' });
export const weekday = fmt({ weekday: 'short' });
export const weekdayLong = fmt({ weekday: 'long' });
export const range = (a: Day, b: Day) => (a === b ? dayMonth(a) : `${dayMonth(a)} – ${dayMonth(b)}`);

/** Today, Tomorrow, or "Fri 25". */
export const nearDay = (d: Day) => {
  const n = daysBetween(today(), d);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : Math.abs(n) < 7 ? `${weekday(d)} ${fromDay(d).getDate()}` : dayMonth(d);
};
export const agoText = (d: Day) => {
  const n = daysBetween(d, today());
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 31 ? `${n} days ago` : dayMonth(d);
};
export const inDays = (d: Day) => {
  const n = daysBetween(today(), d);
  return n <= 0 ? 'Now' : n === 1 ? 'Tomorrow' : `In ${n} days`;
};
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

export const money = (n: number | undefined, currency: string) =>
  n === undefined ? '—' : new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: n >= 100 && Number.isInteger(n) ? 0 : undefined }).format(n);

export const currencies: [string, string][] = [['USD', 'US dollar ($)'], ['EUR', 'Euro (€)'], ['GBP', 'Pound sterling (£)'], ['INR', 'Indian rupee (₹)'], ['AED', 'UAE dirham'], ['AUD', 'Australian dollar'], ['CAD', 'Canadian dollar'], ['CHF', 'Swiss franc'], ['CNY', 'Chinese yuan (¥)'], ['DKK', 'Danish krone'], ['JPY', 'Japanese yen (¥)'], ['KRW', 'South Korean won (₩)'], ['NOK', 'Norwegian krone'], ['NZD', 'New Zealand dollar'], ['PLN', 'Polish złoty'], ['SEK', 'Swedish krona'], ['SGD', 'Singapore dollar'], ['ZAR', 'South African rand'], ['BRL', 'Brazilian real'], ['MXN', 'Mexican peso']];

/** Reads what someone typed as a price: "45", "£1,200.50", "45,50". Undefined when empty, NaN when it isn't a number. */
export const readPrice = (text: string) => (text.trim() ? Number(text.replace(/[^\d.,-]/g, '').replace(/,(?=\d{1,2}$)/, '.').replaceAll(',', '') || NaN) : undefined);

export const awayLabel = { lent: 'Lent out', repair: 'In repair', stored: 'Stored' } as const;
/** "Lent to Sam since 3 Dec" */
export const awayText = (a: Away) => `${a.how === 'lent' ? `Lent ${a.where ? `to ${a.where}` : 'out'}` : a.how === 'repair' ? `In repair${a.where ? ` at ${a.where}` : ''}` : `Stored${a.where ? ` in ${a.where}` : ''}`} since ${dayMonth(a.since)}`;
export const careLabel = { clean: 'Clean', press: 'Needs pressing', dirty: 'Dirty' } as const;
/** What a piece's label says: where it is if it's away, how clean it is otherwise. */
export const stateOf = (p: Piece) => (p.away ? { status: 'away', label: awayLabel[p.away.how] } : p.mend && p.status === 'clean' ? { status: 'press', label: 'To mend' } : { status: p.status, label: careLabel[p.status] });
/** When a piece goes to the wash: "After every wear", "After 5 wears". */
export const washText = (every: number) => (every === 0 ? 'When you put it there' : every === 1 ? 'After every wear' : `After ${every} wears`);
/** The numbers to choose from, with the one already chosen among them. */
export const washChoices = (now?: number): [string, string][] => [...new Set([1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, now || 1])].sort((a, b) => a - b).concat(0).map((n) => [String(n), washText(n)]);
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'You'.slice(0, 1);
export const describe = (p: Piece) => [p.category, p.size && `Size ${p.size}`, p.colour].filter(Boolean).join(' · ');
export const lookName = (e: Entry, outfits: Map<string, Outfit>, pieces: Map<string, Piece>) =>
  (e.outfitId && outfits.get(e.outfitId)?.name) || e.pieceIds.map((id) => pieces.get(id)?.name).filter(Boolean).join(', ') || 'A look';
export const cleanTag = (t: string) => t.trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-');
export const lastNDays = (n: number) => addDays(today(), -(n - 1));
