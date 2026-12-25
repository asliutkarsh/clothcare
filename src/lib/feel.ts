import type { Data } from '../data/shape';
import type { Entry, Feel, Piece } from '../data/types';
import { slotOf, warmth } from './mix';

/** What their answers to "How did it feel?" add up to. */
export interface Taste {
  /** Degrees to add to the weather for them. Below zero for someone who feels the cold. */
  lean: number;
  /** How many answers `lean` comes from. */
  answers: number;
  /** From about -1 for something that never feels right to 1 for something they love every time. */
  piece: Map<string, { score: number; yes: number; no: number; n: number }>;
  /** What was said about the very same pieces before, newest first. */
  look: Map<string, Feel[]>;
}

const key = (ids: string[]) => [...ids].sort().join();
const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
/** The weather a look is made for, in °C. */
export function madeFor(pieces: Piece[]): number | undefined {
  const core = pieces.filter((p) => { const s = slotOf(p); return s && s !== 'extra' && s !== 'shoes' && s !== 'layer'; }), layer = pieces.find((p) => slotOf(p) === 'layer');
  return core.length ? 34 - 10 * mean(core.map(warmth)) + (layer ? -2 - 2 * (warmth(layer) - 1) : 2) : undefined;
}

const said = { cold: -1, right: 0, warm: 1 };
const known = new WeakMap<Entry[], Taste>();
/** Read from everything they've said. A few answers move it a little, and old ones stop counting. */
export function taste(d: Pick<Data, 'entries' | 'piece'>): Taste {
  const have = known.get(d.entries);
  if (have) return have;
  const told = d.entries.filter((e) => e.kind === 'worn' && e.feel && (e.feel.warmth || e.feel.love)).reverse();
  const piece: Taste['piece'] = new Map(), look: Taste['look'] = new Map(), off: number[] = [];
  for (const e of told) {
    const f = e.feel!, pieces = e.pieceIds.map((id) => d.piece.get(id)).filter((p) => p !== undefined);
    look.set(key(e.pieceIds), [...(look.get(key(e.pieceIds)) ?? []), f]);
    if (f.love) for (const p of pieces) {
      const x = piece.get(p.id) ?? { score: 0, yes: 0, no: 0, n: 0 };
      x.n++; if (f.love === 'yes') x.yes++; else if (f.love === 'no') x.no++;
      x.score = (x.yes - x.no * 1.5) / (x.n + 1);
      piece.set(p.id, x);
    }
    const ideal = madeFor(pieces);
    // Cold in a summer dress in the snow says something about the dress. Cold in the right clothes says something about them.
    if (f.warmth && f.temp !== undefined && ideal !== undefined && off.length < 30) off.push(said[f.warmth] - (f.temp - ideal > 7 ? 1 : f.temp - ideal < -7 ? -1 : 0));
  }
  const lean = off.length ? Math.max(-6, Math.min(6, Math.round((off.reduce((a, b) => a + b, 0) / (off.length + 3)) * 8))) || 0 : 0;
  const out = { lean, answers: off.length, piece, look };
  known.set(d.entries, out);
  return out;
}

/** How well a look suits them in this weather, going by what they said about it before. Zero without anything to go by. */
export function fits(t: Taste, pieces: Piece[], temp?: number): number {
  const before = t.look.get(key(pieces.map((p) => p.id)));
  let s = 0;
  if (before) {
    const loves = before.filter((f) => f.love);
    if (loves.length) s += mean(loves.map((f) => ({ yes: 18, fine: 0, no: -40 })[f.love!]));
    const felt = temp === undefined ? undefined : before.filter((f) => f.warmth && f.temp !== undefined).sort((a, b) => Math.abs(a.temp! - temp) - Math.abs(b.temp! - temp))[0];
    if (felt && temp !== undefined) {
      if (felt.warmth === 'cold' && temp <= felt.temp! + 2) s -= 45;
      else if (felt.warmth === 'warm' && temp >= felt.temp! - 2) s -= 45;
      else if (felt.warmth === 'right' && Math.abs(temp - felt.temp!) <= 4) s += 15;
    }
  }
  return s;
}

/** What they told us about the cold, in a sentence. */
export const leanText = ({ lean, answers }: Taste) => (!answers ? undefined : Math.abs(lean) < 1 ? 'You feel the weather much as looks expect you to.'
  : `You feel ${lean < 0 ? 'the cold' : 'the heat'} a little sooner, so looks are chosen as if it were ${Math.abs(lean)}° ${lean < 0 ? 'cooler' : 'warmer'}.`);
export const warmthWord = { cold: 'Too cold', right: 'Just right', warm: 'Too warm' } as const;
export const loveWord = { yes: 'Loved it', fine: 'It was fine', no: 'Not for me' } as const;
export const feelText = (f: Feel) => [f.warmth && warmthWord[f.warmth], f.love && loveWord[f.love].toLowerCase()].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase());

/** The worn look worth asking about: yesterday's, or today's once the day is mostly over. */
export function toAsk(d: Data, now: string, yesterday: string, hour: number): Entry | undefined {
  return d.entries.findLast((e) => e.kind === 'worn' && !e.feel && e.pieceIds.length > 1 && (e.day === yesterday || (e.day === now && hour >= 17)));
}
