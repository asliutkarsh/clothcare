import { db } from '../data/db';
import type { Piece } from '../data/types';
import { colours } from './colours';
import { drawing } from './photos';

const W = 1080, H = 1350, M = 64;
const ink = '#171813', paper = '#F1EDE4', accent = '#2348D8', soft = '#5F6157', butter = '#EBD27A';
const sans = (px: number, w = 700) => `${w} ${px}px 'Geist Variable', system-ui, sans-serif`;
const serif = (px: number) => `italic 500 ${px}px 'Fraunces Variable', Georgia, serif`;
const mono = (px: number) => `500 ${px}px 'JetBrains Mono Variable', monospace`;
type Ctx = CanvasRenderingContext2D;

async function picture(piece: Piece): Promise<HTMLImageElement> {
  const photo = piece.photoIds[0] ? await db.photos.get(piece.photoIds[0]) : undefined;
  const img = new Image();
  const url = photo && URL.createObjectURL(new Blob([photo.data], { type: photo.type }));
  img.src = url ?? drawing(piece.name, piece.category, piece.colour, piece.id);
  await img.decode();
  if (url) setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return img;
}

/** Fills a box with a picture, cropping what doesn't fit, a little above the middle as the app does. */
function cover(c: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const iw = img.naturalWidth || 200, ih = img.naturalHeight || 240, s = Math.max(w / iw, h / ih);
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) * 0.42, iw * s, ih * s);
  c.restore();
}

/** Writes on one line, smaller if it has to be. Returns the width used. */
function line(c: Ctx, text: string, x: number, y: number, font: (px: number) => string, px: number, max: number, colour: string) {
  c.fillStyle = colour;
  do c.font = font(px); while (c.measureText(text).width > max && (px -= 2) > 18);
  let t = text;
  while (c.measureText(t).width > max && t.length > 4) t = `${t.slice(0, -2).trimEnd()}…`;
  c.fillText(t, x, y);
  return c.measureText(t).width;
}

const spaced = (c: Ctx, px: string) => { if ('letterSpacing' in c) c.letterSpacing = px; };

function brand(c: Ctx, right: string) {
  const y = H - M - 34;
  c.fillStyle = accent; c.beginPath(); c.roundRect(M, y, 46, 10, 5); c.fill();
  c.fillStyle = ink; c.beginPath(); c.roundRect(M + 7, y + 15, 39, 10, 5); c.fill();
  c.fillStyle = butter; c.beginPath(); c.roundRect(M, y + 30, 31, 10, 5); c.fill();
  c.font = sans(32, 700); c.fillStyle = ink; c.fillText('Cloth', M + 62, y + 32);
  const at = M + 62 + c.measureText('Cloth').width;
  c.font = sans(32, 500); c.fillText('Care', at, y + 32);
  c.font = mono(20); c.fillStyle = soft; spaced(c, '1.5px'); c.textAlign = 'right'; c.fillText(right.toUpperCase(), W - M, y + 30); c.textAlign = 'left'; spaced(c, '0px');
}

async function sheet(paint: (c: Ctx) => Promise<void> | void): Promise<Blob> {
  await Promise.all([sans(40), sans(32, 500), serif(40), mono(20)].map((f) => document.fonts.load(f, 'Aa'))).catch(() => {});
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d')!;
  c.fillStyle = paper; c.fillRect(0, 0, W, H);
  c.textBaseline = 'alphabetic';
  await paint(c);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('This picture couldn’t be made. Please try again.'))), 'image/png'));
}

/** Boxes for up to six pictures, as shares of the frame. */
const layouts: Record<number, [number, number, number, number][]> = {
  1: [[0, 0, 1, 1]],
  2: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]],
  3: [[0, 0, 0.56, 1], [0.56, 0, 0.44, 0.5], [0.56, 0.5, 0.44, 0.5]],
  4: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  5: [[0, 0, 0.5, 0.55], [0.5, 0, 0.5, 0.55], [0, 0.55, 1 / 3, 0.45], [1 / 3, 0.55, 1 / 3, 0.45], [2 / 3, 0.55, 1 / 3, 0.45]],
  6: [[0, 0, 1 / 3, 0.5], [1 / 3, 0, 1 / 3, 0.5], [2 / 3, 0, 1 / 3, 0.5], [0, 0.5, 1 / 3, 0.5], [1 / 3, 0.5, 1 / 3, 0.5], [2 / 3, 0.5, 1 / 3, 0.5]],
};
function collage(c: Ctx, imgs: HTMLImageElement[], x: number, y: number, w: number, h: number, round = 44) {
  const gap = 6, boxes = layouts[Math.min(6, imgs.length)] ?? [];
  c.save(); c.beginPath(); c.roundRect(x, y, w, h, round); c.clip();
  c.fillStyle = '#D7D1C3'; c.fillRect(x, y, w, h);
  boxes.forEach(([a, b, p, q], i) => { const l = a ? gap / 2 : 0, t = b ? gap / 2 : 0, r = a + p < 0.99 ? gap / 2 : 0, u = b + q < 0.99 ? gap / 2 : 0; cover(c, imgs[i], x + a * w + l, y + b * h + t, p * w - l - r, q * h - t - u); });
  c.restore();
}

/** A look for the home screen widget: a small PNG in base64, with see-through corners. */
export async function small(pieces: Piece[]): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 258; canvas.height = 288;
  const some = pieces.slice(0, 4);
  collage(canvas.getContext('2d')!, await Promise.all(some.map(picture)), 0, 0, 258, 288, 42);
  return canvas.toDataURL('image/png').split(',')[1];
}

export const lookPoster = (name: string, note: string, pieces: Piece[]) => sheet(async (c) => {
  const imgs = await Promise.all(pieces.slice(0, 6).map(picture));
  collage(c, imgs, M, M, W - M * 2, 830);
  const wide = line(c, name, M, 1002, sans, 84, W - M * 2 - 40, ink);
  c.fillStyle = accent; c.fillText('.', M + wide + 2, 1002);
  c.font = `400 29px 'DM Sans Variable', system-ui, sans-serif`; c.fillStyle = soft;
  const words = pieces.map((p) => p.name).join('  ·  ').split(' ');
  let row = '', y = 1064;
  for (const [i, word] of words.entries()) {
    const next = row ? `${row} ${word}` : word;
    if (c.measureText(next).width > W - M * 2) { c.fillText(y > 1100 && i < words.length - 1 ? `${row}…` : row, M, y); y += 42; row = word; if (y > 1150) { row = ''; break; } } else row = next;
  }
  if (row) c.fillText(row, M, y);
  brand(c, note);
});

export interface RecapCard { title: string; accent: string; facts: [string, string][]; pieces: Piece[]; note: string }
export const recapPoster = ({ title, accent: tail, facts, pieces, note }: RecapCard) => sheet(async (c) => {
  const imgs = await Promise.all(pieces.slice(0, 3).map(picture));
  line(c, title, M, 142, sans, 92, W - M * 2, ink);
  line(c, tail, M, 236, serif, 92, W - M * 2, accent);
  collage(c, imgs, M, 296, W - M * 2, 520);
  const col = (W - M * 2 - 24) / 2;
  facts.slice(0, 4).forEach(([big, small], i) => {
    const x = M + (i % 2) * (col + 24), y = 846 + Math.floor(i / 2) * 186;
    c.fillStyle = [ink, accent, butter, '#D9E8DD'][i]; c.beginPath(); c.roundRect(x, y, col, 168, 30); c.fill();
    const text = i < 2 ? '#FFFFFF' : ink;
    line(c, big, x + 28, y + 84, sans, 60, col - 56, text);
    c.globalAlpha = 0.78; line(c, small, x + 28, y + 128, (px) => `400 ${px}px 'DM Sans Variable', system-ui, sans-serif`, 26, col - 56, text); c.globalAlpha = 1;
  });
  brand(c, note);
});

export interface YearCard { title: string; accent: string; /** The month the first column is, from 0. */ first: number; days: { month: number; date: number; colours: string[] }[]; top: { name: string; days: number }[]; note: string }
/** A column for each month, a row for each date, in the colours that were worn. */
export const yearPoster = ({ title, accent: tail, first, days, top, note }: YearCard) => sheet((c) => {
  const wide = line(c, title, M, 132, sans, 78, 520, ink);
  line(c, tail, M + wide + 20, 132, serif, 78, W - M * 2 - wide - 20, accent);
  const gap = 7, w = (W - M * 2 - gap * 11) / 12, h = 25, top0 = 214;
  c.font = mono(20); c.fillStyle = soft; c.textAlign = 'center';
  for (let i = 0; i < 12; i++) c.fillText('JFMAMJJASOND'[(first + i) % 12], M + i * (w + gap) + w / 2, top0 - 18);
  c.textAlign = 'left';
  for (const { month, date, colours: names } of days) {
    const x = M + month * (w + gap), y = top0 + (date - 1) * (h + 4);
    c.save(); c.beginPath(); c.roundRect(x, y, w, h, 7); c.clip();
    if (!names.length) { c.fillStyle = '#E4DED0'; c.fillRect(x, y, w, h); }
    names.forEach((n, i) => { c.fillStyle = colours[n]; c.fillRect(x + (i * w) / names.length, y, w / names.length + 1, h); });
    c.restore();
    if (names.length) { c.strokeStyle = 'rgba(23,24,19,.2)'; c.lineWidth = 1.5; c.beginPath(); c.roundRect(x, y, w, h, 7); c.stroke(); }
  }
  let x = M;
  for (const t of top.slice(0, 5)) {
    c.font = `500 25px 'DM Sans Variable', system-ui, sans-serif`;
    const text = `${t.name} ${t.days}`, need = 38 + c.measureText(text).width + 26;
    if (x + need > W - M + 26) break;
    c.fillStyle = colours[t.name]; c.beginPath(); c.arc(x + 13, 1190, 13, 0, 7); c.fill(); c.strokeStyle = 'rgba(23,24,19,.22)'; c.lineWidth = 1.5; c.stroke();
    c.fillStyle = ink; c.fillText(text, x + 38, 1199);
    x += need;
  }
  brand(c, note);
});
