import type { NewPhoto } from '../data/actions';
import { findSubject } from './cutout';

/** Oklab: distances in it match how different two colours look. */
function lab(r: number, g: number, b: number): [number, number, number] {
  const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459945 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
/** What people call these colours, on fabric and in ordinary light. The dots in the app are drawn in only one shade of each. */
const shades: Record<string, number[][]> = {
  Black: [[42, 43, 39], [24, 24, 26]], White: [[246, 244, 238], [226, 226, 224], [206, 206, 208]], Grey: [[154, 155, 150], [108, 110, 110], [176, 177, 175]],
  Navy: [[38, 52, 92], [28, 34, 58]], Blue: [[78, 116, 201], [126, 156, 200], [92, 124, 166]], Indigo: [[60, 74, 120], [58, 70, 98]],
  Sand: [[205, 180, 140], [188, 158, 112], [170, 138, 96]], Cream: [[234, 223, 196]], Oat: [[216, 199, 166]], Brown: [[122, 85, 56], [84, 58, 42]], Cognac: [[156, 91, 50], [134, 70, 38]],
  Green: [[75, 122, 92], [40, 92, 62], [34, 62, 48], [120, 166, 128]], Olive: [[122, 122, 72], [88, 90, 56]], Red: [[190, 40, 44], [160, 24, 34], [205, 62, 48]], Burgundy: [[110, 42, 53], [82, 26, 38]],
  Pink: [[217, 154, 165], [236, 186, 194], [214, 102, 134]], Purple: [[123, 94, 148], [84, 58, 108]], Yellow: [[221, 187, 78], [240, 214, 110]], Orange: [[208, 127, 58], [226, 108, 44]],
};
const named = Object.entries(shades).flatMap(([name, all]) => all.map(([r, g, b]) => ({ name, at: lab(r, g, b) })));
/** Names that people wouldn't call two different colours. */
const family: Record<string, string> = { White: 'pale', Cream: 'pale', Oat: 'pale', Sand: 'earth', Brown: 'earth', Cognac: 'earth', Orange: 'earth', Navy: 'blue', Blue: 'blue', Indigo: 'blue', Red: 'red', Burgundy: 'red', Green: 'green', Olive: 'green', Black: 'dark', Grey: 'grey' };

/** The nearest name for one colour, and how far off it is. */
function nearest([L, A, B]: [number, number, number]) {
  let best = named[0], near = Infinity;
  // Folds and shadows change how light a fabric looks far more than its hue.
  for (const c of named) { const q = Math.hypot((L - c.at[0]) * 0.55, A - c.at[1], B - c.at[2]); if (q < near) { near = q; best = c; } }
  return best.name;
}
export const nameOf = (r: number, g: number, b: number) => nearest(lab(r, g, b));

/** Two colours with the same kin pass for one another in a wardrobe. */
export const kin = (colour: string) => family[colour] ?? colour;

/** The name of a piece's colour, from the pixels of its photo. Undefined when the photo doesn't make it clear. */
export function nameColour(px: Uint8ClampedArray, w: number, h: number): string | undefined {
  const { alpha, share } = findSubject(px, w, h);
  // Without a plain background, the middle of the photo is the best guess at where the piece is.
  const plain = share > 0.1 && share < 0.85;
  const votes = new Map<string, number>();
  let all = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const middle = Math.exp(-(((x / w - 0.5) / 0.26) ** 2 + ((y / h - 0.5) / 0.3) ** 2));
    const weight = plain ? (alpha[i] / 255) * (0.35 + middle) : middle;
    if (weight < 0.05) continue;
    const name = nameOf(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    votes.set(name, (votes.get(name) ?? 0) + weight);
    all += weight;
  }
  if (!all) return undefined;
  const sums = new Map<string, number>();
  for (const [name, v] of votes) sums.set(kin(name), (sums.get(kin(name)) ?? 0) + v / all);
  const [first, second, third] = [...sums].sort((a, b) => b[1] - a[1]);
  // A wrong colour is worse than none, so a busy photo gets no answer.
  if (plain && third && first[1] < 0.42 && second[1] > 0.2 && third[1] > 0.16) return 'Multi';
  if (first[1] < (plain ? 0.42 : 0.62)) return undefined;
  return [...votes].filter(([n]) => kin(n) === first[0]).sort((a, b) => b[1] - a[1])[0][0];
}

/** A small copy of a photo, as pixels. */
export async function pixels(photo: Blob | NewPhoto): Promise<ImageData> {
  const bitmap = await createImageBitmap(photo instanceof Blob ? photo : new Blob([photo.data], { type: photo.type }));
  const scale = Math.min(1, 220 / Math.max(bitmap.width, bitmap.height)), w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return ctx.getImageData(0, 0, w, h);
}

/** Reads a photo's colour on this device. Never fails: a photo it can't read just has no colour. */
export async function readColour(photo: Blob | NewPhoto): Promise<string | undefined> {
  try { const { data, width, height } = await pixels(photo); return nameColour(data, width, height); } catch { return undefined; }
}

export interface Tone { name: string; hex: string; /** How much of the picture it is, from 0 to 1. */ share: number }
const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/** One spot of a picture, averaged over its neighbours. */
export function toneAt({ data, width: w, height: h }: ImageData, x: number, y: number): Tone {
  const sum = [0, 0, 0];
  let n = 0;
  for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2); j++) for (let i = Math.max(0, x - 2); i <= Math.min(w - 1, x + 2); i++, n++) for (let k = 0; k < 3; k++) sum[k] += data[(j * w + i) * 4 + k];
  const rgb = sum.map((v) => v / Math.max(1, n));
  return { name: nameOf(rgb[0], rgb[1], rgb[2]), hex: hex(rgb), share: 0.2 };
}
/** The colours that make a picture what it is, the strongest first. A small bright patch counts for more than a large grey one. */
export function tones({ data, width, height }: ImageData, most = 6): Tone[] {
  const found = new Map<string, { n: number; rgb: number[]; vivid: number }>(), all = width * height;
  for (let i = 0; i < all; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], at = lab(r, g, b), name = nearest(at);
    const f = found.get(name) ?? { n: 0, rgb: [0, 0, 0], vivid: 0 };
    f.n++; f.rgb[0] += r; f.rgb[1] += g; f.rgb[2] += b; f.vivid += Math.hypot(at[1], at[2]);
    found.set(name, f);
  }
  const list = [...found].map(([name, f]) => ({ name, hex: hex(f.rgb.map((v) => v / f.n)), share: f.n / all, pull: (f.n / all) * (1 + (f.vivid / f.n) * 14) })).filter((t) => t.share > 0.025).sort((a, b) => b.pull - a.pull);
  // Two names for nearly the same colour would only repeat each other.
  return list.filter((t, i) => list.findIndex((o) => kin(o.name) === kin(t.name)) === i).slice(0, most).map(({ name, hex, share }) => ({ name, hex, share }));
}
/** From here on, two colours pass for the same. */
export const CLOSE = 0.57;
/** How close a piece's colour is to one from a picture, from 0 to 1. */
export function match(colour: string | undefined, tone: string): number {
  if (!colour || !shades[colour]) return colour === 'Multi' ? 0.3 : 0;
  if (colour === tone) return 1;
  const near = Math.min(...named.filter((c) => c.name === colour).flatMap((a) => named.filter((c) => c.name === tone).map((b) => Math.hypot((a.at[0] - b.at[0]) * 0.55, a.at[1] - b.at[1], a.at[2] - b.at[2]))));
  return Math.max(Math.exp(-((near / 0.065) ** 2)) * 0.9, kin(colour) === kin(tone) ? 0.4 : 0);
}
