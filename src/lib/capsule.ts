import type { Data } from '../data/shape';
import type { Piece } from '../data/types';
import { quiet, slotOf, warmth, type Slot } from './mix';

export type Season = 'warm' | 'cold' | 'any';
export interface Capsule { pieces: Piece[]; /** Every look they make: tops with bottoms, or a dress, with shoes, with or without a layer. */ count: number; looks: Piece[][] }

const loud = (p: Piece) => (p.colour && !quiet.has(p.colour) ? p.colour : undefined);
/** One strong colour to a look, and nothing for snow with something for the beach. */
function goes(pieces: Piece[]) {
  let strong: string | undefined, low = 3, high = 1;
  for (const p of pieces) {
    const c = loud(p), slot = slotOf(p);
    if (c && strong && c !== strong) return false;
    strong ??= c;
    if (slot !== 'layer' && slot !== 'extra') { const w = warmth(p); low = Math.min(low, w); high = Math.max(high, w); }
  }
  return high - low < 2;
}

/** Every look a set of pieces makes. */
export function* every(pieces: Piece[]): Generator<Piece[]> {
  const of = (s: Slot) => pieces.filter((p) => slotOf(p) === s);
  const shoes = of('shoes'), layers = of('layer'), feet = shoes.length ? shoes.map((p) => [p]) : [[]], over = [[], ...layers.map((p) => [p])];
  const bases = [...of('dress').map((p) => [p]), ...of('top').flatMap((t) => of('bottom').map((b) => [t, b]))].filter(goes);
  for (const base of bases) for (const f of feet) for (const o of over) { const look = [...o, ...base, ...f]; if (goes(look)) yield look; }
}

interface Fact { slot?: Slot; loud: number; warm: number; love: number }
const names: string[] = [];
/** A piece as numbers. Finding the best capsule means counting looks tens of thousands of times. */
function fact(p: Piece, love = 0): Fact {
  const c = loud(p);
  if (c && !names.includes(c)) names.push(c);
  return { slot: slotOf(p), loud: c ? names.indexOf(c) + 1 : 0, warm: warmth(p), love };
}
/** How many looks `every` would give. */
function count(all: Fact[]) {
  const shoes: Fact[] = [], layers = new Map<number, number>(), bottoms: Fact[] = [];
  let n = 0, coats = 0;
  for (const f of all) if (f.slot === 'shoes') shoes.push(f); else if (f.slot === 'bottom') bottoms.push(f); else if (f.slot === 'layer') { coats++; layers.set(f.loud, (layers.get(f.loud) ?? 0) + 1); }
  const finish = (strong: number, low: number, high: number) => {
    const over = (c: number) => 1 + (c ? (layers.get(0) ?? 0) + (layers.get(c) ?? 0) : coats);
    if (!shoes.length) { n += over(strong); return; }
    for (const s of shoes) if (!(s.loud && strong && s.loud !== strong) && Math.max(high, s.warm) - Math.min(low, s.warm) < 2) n += over(strong || s.loud);
  };
  for (const t of all) {
    if (t.slot === 'dress') finish(t.loud, t.warm, t.warm);
    if (t.slot === 'top') for (const b of bottoms) if (!(t.loud && b.loud && t.loud !== b.loud) && Math.abs(t.warm - b.warm) < 2) finish(t.loud || b.loud, Math.min(t.warm, b.warm), Math.max(t.warm, b.warm));
  }
  return n;
}
export const countLooks = (pieces: Piece[]) => count(pieces.map((p) => fact(p)));

/** The few pieces that make the most looks together. `keep` always stays in. */
export function capsule(d: Data, { size, season = 'any', keep = [], not = [] }: { size: number; season?: Season; keep?: string[]; not?: string[] }): Capsule {
  const held = keep.map((id) => d.piece.get(id)).filter((p) => p !== undefined);
  const fits = (p: Piece) => season === 'any' || (season === 'warm' ? warmth(p) < 3 : warmth(p) > 1);
  const love = (p: Piece) => (p.favourite ? 6 : 0) + Math.min(12, d.wears.get(p.id)?.count ?? 0) * 0.4 + (loud(p) ? 0 : 2) + (season === 'warm' ? 3 - warmth(p) : season === 'cold' ? warmth(p) : 0);
  const pool = (['top', 'bottom', 'dress', 'shoes', 'layer'] as Slot[]).flatMap((s) => {
    const all = d.home.filter((p) => slotOf(p) === s && !held.includes(p) && !not.includes(p.id)), some = all.filter(fits);
    return (some.length || s === 'layer' ? some : all).sort((a, b) => love(b) - love(a)).slice(0, 36);
  });
  const facts = new Map([...held, ...pool].map((p) => [p, fact(p, love(p))])), score = (fs: Fact[]) => count(fs) + fs.reduce((sum, f) => sum + f.love, 0) * 0.02;
  // A fair start: roughly how a small suitcase is filled. Then one swap at a time for as long as it helps.
  const want: [Slot, number][] = [['shoes', Math.max(1, Math.round(size / 6))], ['layer', Math.round(size / 6)], ['bottom', Math.max(1, Math.round(size * 0.28))], ['top', size], ['dress', size], ['bottom', size], ['shoes', size], ['layer', size]];
  const set = held.slice(0, size);
  for (const [slot, n] of want) for (const p of pool.filter((x) => slotOf(x) === slot)) if (set.length < size && set.filter((x) => slotOf(x) === slot).length < n && !set.includes(p)) set.push(p);
  let best = score(set.map((p) => facts.get(p)!));
  for (let round = 0; round < 40; round++) {
    let swap: { at: number; p: Piece; s: number } | undefined;
    for (let at = held.length; at < set.length; at++) {
      const tried = set.map((p) => facts.get(p)!);
      for (const p of pool) { if (set.includes(p)) continue; tried[at] = facts.get(p)!; const s = score(tried); if (s > (swap?.s ?? best) + 1e-9) swap = { at, p, s }; }
    }
    if (!swap) break;
    set[swap.at] = swap.p; best = swap.s;
  }
  // A few looks to show, each bringing in pieces the ones before it didn't.
  const all = [...every(set)], used = new Map<string, number>(), looks: Piece[][] = [];
  while (looks.length < 9 && looks.length < all.length) {
    let top: Piece[] | undefined, low = Infinity;
    for (const l of all) { if (looks.includes(l)) continue; const s = l.reduce((a, p) => a + (used.get(p.id) ?? 0), 0) / l.length + (l.length > 3 ? 0 : 0.1); if (s < low) { low = s; top = l; } }
    looks.push(top!);
    for (const p of top!) used.set(p.id, (used.get(p.id) ?? 0) + 1);
  }
  const order: Slot[] = ['layer', 'top', 'dress', 'bottom', 'shoes', 'extra'];
  return { pieces: [...set].sort((a, b) => order.indexOf(slotOf(a) ?? 'extra') - order.indexOf(slotOf(b) ?? 'extra')), count: all.length, looks };
}
