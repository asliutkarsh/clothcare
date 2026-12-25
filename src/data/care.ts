import type { Label, Piece } from './types';

/** Reads care notes the way people write them: "30° inside out", "Hand wash cold", "Dry clean once a season". */
export function readLabel(notes = ''): Label | undefined {
  const t = notes.toLowerCase(), gentle = /gentle|delicate|wool (?:cycle|wash|programme)|wash(?:ing)? bag/.test(t) || undefined;
  const temp = [...t.matchAll(/\b(\d{2})\s*(?:°|º|degrees|c\b)/g)].map((m) => Number(m[1])).find((n) => n >= 20 && n <= 95);
  if (/hand[- ]?wash|wash(?:ed)? by hand/.test(t) && !/(?:not|n’t|n't|never) hand/.test(t)) return { how: 'hand' };
  if (temp) return { how: 'machine', temp, gentle };
  if (/dry[- ]?clean/.test(t) && !/(?:not|n’t|n't|never) dry[- ]?clean/.test(t)) return { how: 'dry' };
  if (/machine|\bcold wash|wash(?:ed)? cold|cool wash|wool cycle/.test(t) || gentle) return { how: 'machine', temp: 30, gentle };
  return undefined;
}
/** What the person set, or what the care notes say. */
export const labelOf = (p: Pick<Piece, 'label' | 'careNotes'>) => p.label ?? readLabel(p.careNotes);
export const labelText = (l: Label) => (l.how === 'hand' ? 'By hand' : l.how === 'dry' ? 'Dry clean' : `${l.temp ? `${l.temp}°` : 'Machine wash'}${l.gentle ? ', gentle' : ''}`);

export type Shade = 'darks' | 'colours' | 'lights';
const dark = ['Black', 'Navy', 'Indigo', 'Brown', 'Burgundy', 'Olive', 'Grey'], light = ['White', 'Cream', 'Oat', 'Sand'];
export const shadeOf = (colour?: string): Shade => (light.includes(colour ?? '') ? 'lights' : dark.includes(colour ?? '') ? 'darks' : 'colours');

export interface WashLoad {
  key: string;
  /** "Darks", "Gentle lights", "By hand" */
  title: string;
  /** What to set the machine to: the coolest any of them takes. */
  temp?: number;
  /** Pieces with no label to go by. */
  unsure: number;
  pieces: Piece[];
}

/** Splits what's waiting into loads that can go in together: by how it's washed, how gently, and light from dark. */
export function sortWash(pieces: Piece[]): WashLoad[] {
  const loads = new Map<string, WashLoad>();
  for (const p of pieces) {
    const l = labelOf(p), sturdy = /shoe|boot|sneaker|bag|belt|jewel|watch|hat/i.test(p.category);
    const how = l?.how ?? (sturdy ? 'hand' : 'machine'), shade = shadeOf(p.colour), gentle = !!l?.gentle;
    const key = how === 'machine' ? `${shade}${gentle ? '-gentle' : ''}` : how;
    const title = how === 'hand' ? 'By hand' : how === 'dry' ? 'For the dry cleaner' : gentle ? `Gentle ${shade}` : shade.replace(/^./, (c) => c.toUpperCase());
    const load = loads.get(key) ?? { key, title, unsure: 0, pieces: [] };
    load.pieces.push(p);
    // Without a label, 30° does no harm.
    if (how === 'machine') load.temp = Math.min(load.temp ?? 95, l?.temp ?? 30);
    if (!l && how === 'machine') load.unsure++;
    loads.set(key, load);
  }
  const rank = (l: WashLoad) => (l.key === 'dry' ? 2 : l.key === 'hand' ? 1 : 0);
  return [...loads.values()].sort((a, b) => rank(a) - rank(b) || b.pieces.length - a.pieces.length);
}
