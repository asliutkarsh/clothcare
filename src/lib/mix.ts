import { daysBetween, today } from '../data/days';
import type { Piece } from '../data/types';
import type { Data } from '../data/shape';
import { fits, taste } from './feel';

export type Slot = 'layer' | 'top' | 'dress' | 'bottom' | 'shoes' | 'extra';
export const slotName: Record<Slot, string> = { layer: 'Layer', top: 'Top', dress: 'Dress', bottom: 'Bottoms', shoes: 'Shoes', extra: 'Accessory' };
const order: Slot[] = ['layer', 'top', 'dress', 'bottom', 'shoes', 'extra'];

const kinds: [RegExp, Slot][] = [
  [/outer|coat|jacket|blazer|parka/i, 'layer'], [/dress(?! ?shirt)|jumpsuit|playsuit/i, 'dress'], [/bottom|trouser|pants|jean|skirt|shorts|legging/i, 'bottom'],
  [/shoe|boot|sneaker|trainer|sandal|loafer|heel/i, 'shoes'], [/access|bag|tote|hat|beanie|belt|scarf|jewel|watch|glove/i, 'extra'], [/top|shirt|tee|blouse|knit|sweat|jumper|hoodie|polo|cardigan/i, 'top'],
];
/** Where a piece goes in a look: from its category, or from its name when the category is one of the person's own. */
export const slotOf = (p: Pick<Piece, 'name' | 'category'>) => (kinds.find(([re]) => re.test(p.category)) ?? kinds.find(([re]) => re.test(p.name)))?.[1];

const about = (p: Piece) => `${p.name} ${p.fabric ?? ''} ${p.tags.join(' ')}`;
/** 1 for summer clothes, 3 for winter ones, 2 for the rest. */
export const warmth = (p: Piece) => (/wool|cashmere|down|puffer|parka|fleece|knit|merino|sweater|jumper|hoodie|winter|flannel|quilted|roll neck|shearling/i.test(about(p)) ? 3 : /linen|summer|tank|vest|shorts|sandal|sleeveless|slip/i.test(about(p)) ? 1 : 2);
export const quiet = new Set(['Black', 'White', 'Grey', 'Navy', 'Indigo', 'Sand', 'Cream', 'Oat', 'Brown', 'Cognac']);

export interface Sky { temp?: number; rain?: boolean }
interface Wish extends Sky {
  keep?: Piece[];
  /** Leave out a layer or an accessory, whatever the weather. */
  skip?: Slot[];
  /** Always include these where there is something to choose. */
  want?: Slot[];
  /** Looks already shown, as made by `lookKey`. */
  seen?: Iterable<string>;
  /** Anything else that makes one look better than another. A strong preference is about 100. */
  prefer?: (pieces: Piece[]) => number;
  random?: () => number;
}
export const lookKey = (pieces: Piece[]) => pieces.map((p) => p.id).sort().join();

/** How well a set of pieces works together today. Higher is better. */
function rate(pieces: Piece[], d: Data, { temp: real, rain }: Sky) {
  const t = taste(d), temp = real === undefined ? undefined : real + t.lean;
  let s = fits(t, pieces, real) * pieces.length * 0.5;
  for (const p of pieces) {
    const last = d.wears.get(p.id)?.last;
    s += Math.min(40, last ? daysBetween(last, today()) : 34) * 0.6 + (p.favourite ? 7 : 0) - (p.status === 'press' ? 12 : 0) + (t.piece.get(p.id)?.score ?? 0) * 12;
    const slot = slotOf(p);
    if (temp !== undefined && slot !== 'extra') {
      const wanted = temp < 8 ? 3 : temp < 19 ? 2 : 1;
      s -= Math.abs(warmth(p) - wanted) * (slot === 'shoes' ? 4 : 13);
    }
    if (rain) s += (/rain|waterproof|gore|nylon|rubber/i.test(about(p)) ? 16 : 0) - (/suede|silk|canvas|satin/i.test(about(p)) ? 12 : 0);
  }
  const loud = new Set(pieces.map((p) => p.colour).filter((c): c is string => !!c && !quiet.has(c)));
  s -= Math.max(0, loud.size - 1) * 22;
  const shared = pieces.flatMap((p) => p.tags).filter((t, i, all) => all.indexOf(t) !== i);
  return s + Math.min(3, new Set(shared).size) * 6;
}

/** Puts a look together from what is ready to wear: a top and bottoms or a dress, then a layer, shoes and an accessory where they fit. */
export function mix(d: Data, wish: Wish = {}): Piece[] {
  const { rain, keep = [], skip = [], want = [], random = Math.random } = wish, temp = wish.temp === undefined ? undefined : wish.temp + taste(d).lean;
  const seen = new Set(wish.seen);
  const kept = new Map(keep.map((p) => [slotOf(p), p]));
  const ready = d.home.filter((p) => p.status !== 'dirty' && !p.mend);
  const pool = (s: Slot) => (kept.has(s) ? [kept.get(s)!] : ready.filter((p) => slotOf(p) === s));
  const dresses = pool('dress'), tops = pool('top'), bottoms = pool('bottom');
  const two = tops.length > 0 && bottoms.length > 0 && !kept.has('dress');
  const one = dresses.length > 0 && !kept.has('top') && !kept.has('bottom');
  if (!two && !one) return [];
  const pick = (s: Slot) => { const all = pool(s); return all[Math.floor(random() * all.length)]; };
  let best: { pieces: Piece[]; score: number } | undefined;
  for (let i = 0; i < (wish.prefer ? 600 : 90); i++) {
    const base: Slot[] = one && (!two || random() < Math.min(0.4, dresses.length / (tops.length + dresses.length))) ? ['dress'] : ['top', 'bottom'];
    const layer = kept.has('layer') || want.includes('layer') || (!skip.includes('layer') && (temp === undefined ? random() < 0.6 : temp < 17 || !!rain));
    const extra = kept.has('extra') || want.includes('extra') || (!skip.includes('extra') && random() < 0.5);
    const slots = [...base, 'shoes' as Slot, ...(layer ? ['layer' as Slot] : []), ...(extra ? ['extra' as Slot] : [])];
    const pieces = order.filter((s) => slots.includes(s)).map(pick).filter((p) => p !== undefined);
    const score = rate(pieces, d, wish) / pieces.length + random() * 9 + (wish.prefer?.(pieces) ?? 0) - (seen.has(lookKey(pieces)) ? 1000 : 0);
    if (!best || score > best.score) best = { pieces, score };
  }
  return best!.pieces;
}

/** Another piece for one place in a look, leaving the rest as it is. */
export function swapOne(look: Piece[], piece: Piece, d: Data, sky: Sky, tried: string[] = []): Piece | undefined {
  const slot = slotOf(piece), others = look.filter((p) => p !== piece);
  const all = d.home.filter((p) => p.status !== 'dirty' && !p.mend && p.id !== piece.id && slotOf(p) === slot);
  const fresh = all.filter((p) => !tried.includes(p.id));
  return (fresh.length ? fresh : all).map((p) => ({ p, s: rate([...others, p], d, sky) })).sort((a, b) => b.s - a.s)[0]?.p;
}
