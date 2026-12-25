import type { Data } from '../data/shape';
import type { Piece } from '../data/types';
import { quiet, slotOf, warmth, type Slot } from './mix';
import { looksWith, weighUp } from './wish';

/** Plain, hard-working things. Which one is missing depends on what's already there. */
const ideas: [name: string, category: string, colour: string, slot: Slot][] = [
  ['White Shirt', 'Tops', 'White', 'top'], ['Black Tee', 'Tops', 'Black', 'top'], ['Navy Knit', 'Tops', 'Navy', 'top'], ['Cream Knit', 'Tops', 'Cream', 'top'], ['White Tee', 'Tops', 'White', 'top'], ['Linen Shirt', 'Tops', 'Sand', 'top'],
  ['Dark Jeans', 'Bottoms', 'Indigo', 'bottom'], ['Black Trousers', 'Bottoms', 'Black', 'bottom'], ['Sand Chinos', 'Bottoms', 'Sand', 'bottom'], ['Linen Trousers', 'Bottoms', 'Cream', 'bottom'], ['Wool Trousers', 'Bottoms', 'Grey', 'bottom'],
  ['White Sneakers', 'Shoes', 'White', 'shoes'], ['Black Boots', 'Shoes', 'Black', 'shoes'], ['Brown Loafers', 'Shoes', 'Brown', 'shoes'], ['Leather Sandals', 'Shoes', 'Cognac', 'shoes'],
  ['Navy Blazer', 'Outerwear', 'Navy', 'layer'], ['Trench Coat', 'Outerwear', 'Sand', 'layer'], ['Grey Wool Coat', 'Outerwear', 'Grey', 'layer'],
];

type Kind = { slot?: Slot; loud: string; warm: number };
const kindOf = (p: Piece): Kind => ({ slot: slotOf(p), loud: p.colour && !quiet.has(p.colour) ? p.colour : '', warm: warmth(p) });
const tag = (k: Kind) => `${k.slot}|${k.loud}|${k.warm}`;
/** How many pieces there are of each kind. Pieces of a kind go with the same things, so whole wardrobes can be counted at once. */
type Heap = Map<string, Kind & { n: number }>;
const heap = (pieces: Piece[]) => { const m: Heap = new Map(); for (const p of pieces) { const k = kindOf(p), t = tag(k), was = m.get(t); if (was) was.n++; else m.set(t, { ...k, n: 1 }); } return m; };
/** The same looks `every` in capsule.ts makes: tops with bottoms, or a dress, with shoes, with or without a layer. */
function count(m: Heap): number {
  const of = (s: Slot) => [...m.values()].filter((k) => k.slot === s && k.n > 0), shoes = of('shoes'), layers = of('layer'), bottoms = of('bottom');
  const over = (loud: string) => 1 + layers.reduce((a, l) => a + (!loud || !l.loud || l.loud === loud ? l.n : 0), 0);
  const finish = (times: number, loud: string, low: number, high: number) => (shoes.length
    ? shoes.reduce((a, s) => a + ((s.loud && loud && s.loud !== loud) || Math.max(high, s.warm) - Math.min(low, s.warm) > 1 ? 0 : times * s.n * over(loud || s.loud)), 0) : times * over(loud));
  let n = 0;
  for (const t of of('dress')) n += finish(t.n, t.loud, t.warm, t.warm);
  for (const t of of('top')) for (const b of bottoms) if (!(t.loud && b.loud && t.loud !== b.loud) && Math.abs(t.warm - b.warm) < 2) n += finish(t.n * b.n, t.loud || b.loud, Math.min(t.warm, b.warm), Math.max(t.warm, b.warm));
  return n;
}
export const looksIn = (pieces: Piece[]) => count(heap(pieces));
/** Counts with one piece more or fewer. */
function shifted(m: Heap, p: Piece, by: 1 | -1) { const k = kindOf(p), t = tag(k), copy = new Map(m), was = m.get(t); copy.set(t, { ...k, n: (was?.n ?? 0) + by }); return count(copy); }

export interface Gap { piece: Piece; /** Looks it would add. */ more: number; looks: Piece[][] }
export interface Missing {
  /** Looks their clothes make now. */
  now: number;
  /** Enough to wear something different every day of the year. */
  enough: boolean;
  gaps: Gap[];
  /** Pieces that go with the least, and what would help each. */
  alone: { piece: Piece; looks: number; help?: Piece; then: number }[];
}

/** The one piece that would do the most for a wardrobe. `not` holds names already turned down. */
export function missing(d: Data, not: string[] = []): Missing {
  const own = d.pieces.filter((p) => slotOf(p) && slotOf(p) !== 'extra'), all = heap(own), now = count(all);
  // Their own name for a category, if they changed it.
  const place = (category: string, slot: Slot) => (d.settings.categories.includes(category) ? category : d.settings.categories.find((c) => slotOf({ name: '', category: c }) === slot) ?? category);
  const known = new Map<string, number>();
  const options = ideas.filter(([name]) => !not.includes(name)).map(([name, category, colour, slot]) => {
    const piece: Piece = { id: `idea-${name.toLowerCase().replaceAll(' ', '-')}`, name, category: place(category, slot), colour, status: 'clean', favourite: false, tags: [], needsPress: false, archived: false, photoIds: [], createdAt: 0, updatedAt: 0 };
    const k = tag(kindOf(piece));
    if (!known.has(k)) known.set(k, shifted(all, piece, 1) - now);
    const v = weighUp(piece, d), similar = own.filter((p) => slotOf(p) === slot && p.colour === colour).length;
    return { piece, slot, more: known.get(k)!, twin: v.twins.length > 0, similar: v.close.length + similar };
  }).filter((x) => !x.twin && x.more > 0).sort((a, b) => b.more - a.more || a.similar - b.similar);
  const best: typeof options = [];
  for (const x of options) if (best.length < 3 && !best.some((b) => b.slot === x.slot)) best.push(x);

  const each = new Map<string, number>();
  // Looks count without shoes when there are none, so the only pair is in all of them.
  const pairs = own.filter((p) => slotOf(p) === 'shoes').length;
  const uses = (p: Piece) => { const k = tag(kindOf(p)); if (!each.has(k)) each.set(k, pairs === 1 && slotOf(p) === 'shoes' ? now : now - shifted(all, p, -1)); return each.get(k)!; };
  const usual = own.map(uses).sort((a, b) => a - b)[Math.floor(own.length / 2)] ?? 0;
  const alone = now < 8 ? [] : own.map((piece) => ({ piece, looks: uses(piece) })).filter((x) => x.looks < usual * 0.4).sort((a, b) => a.looks - b.looks || a.piece.name.localeCompare(b.piece.name)).slice(0, 3).map(({ piece, looks }) => {
    let help: Piece | undefined, then = looks;
    for (const o of options) { const k = tag(kindOf(o.piece)), more = new Map(all), was = all.get(k); more.set(k, { ...kindOf(o.piece), n: (was?.n ?? 0) + 1 }); const n = count(more) - shifted(more, piece, -1); if (n > then) { then = n; help = o.piece; } }
    return { piece, looks, help, then };
  });
  return { now, enough: now >= 365, gaps: best.map(({ piece, more }) => ({ piece, more, looks: looksWith(piece, d) })), alone };
}
