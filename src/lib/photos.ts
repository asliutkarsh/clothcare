import { useEffect, useState } from 'react';
import { db } from '../data/db';
import type { NewPhoto } from '../data/actions';

const MAX_SIDE = 1400;

/** Shrinks a photo so it is quick to load and small to back up. */
export async function readPhoto(file: Blob): Promise<NewPhoto> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error('This photo can’t be opened here. Try a JPG or PNG.'); });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d')!;
    // JPEG has no transparency, so a cut-out sits on paper instead of black.
    ctx.fillStyle = '#FAF8F2';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.84));
    if (!blob) throw new Error('This photo couldn’t be saved. Try another one.');
    return { type: blob.type, data: await blob.arrayBuffer() };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The pictures among some files. Phones don't always say what an HEIC file is. */
export const pictures = (files: Iterable<File> | null) => [...(files ?? [])].filter((x) => x.type.startsWith('image/') || /\.(heic|heif)$/i.test(x.name));
export type Shot = NewPhoto & { url: string };
export const toShot = (p: NewPhoto): Shot => ({ ...p, url: URL.createObjectURL(new Blob([p.data], { type: p.type })) });

const urls = new Map<string, string>();
const waiting = new Set<(id: string) => void>();
/** Call when a photo turns up after its piece, as they do while syncing. */
export const photoArrived = (id: string) => { urls.delete(id); waiting.forEach((f) => f(id)); };

/** A stored photo as a URL: undefined while loading, empty if it isn't on this device. Photos never change, so each is read once. */
export function usePhoto(id?: string) {
  const [asked, redraw] = useState(0);
  useEffect(() => {
    if (!id || urls.get(id)) return;
    let live = true;
    const arrived = (which: string) => { if (which === id) redraw((n) => n + 1); };
    waiting.add(arrived);
    if (!urls.has(id)) void db.photos.get(id).then((p) => {
      if (!urls.has(id)) urls.set(id, p ? URL.createObjectURL(new Blob([p.data], { type: p.type })) : '');
      if (live) redraw((n) => n + 1);
    });
    return () => { live = false; waiting.delete(arrived); };
  }, [id, asked]);
  return id ? urls.get(id) : undefined;
}

export const colours: Record<string, string> = {
  Black: '#2A2B27', White: '#F4F1E8', Grey: '#9A9B94', Navy: '#26345C', Blue: '#4E74C9', Indigo: '#3C4A78', Sand: '#CDB48C', Cream: '#EADFC4', Oat: '#D8C7A6',
  Brown: '#7A5538', Cognac: '#9C5B32', Green: '#4B7A5C', Olive: '#7A7A48', Red: '#B2452D', Burgundy: '#6E2A35', Pink: '#D99AA5', Purple: '#7B5E94', Yellow: '#DDBB4E', Orange: '#D07F3A', Multi: '#8FA2B8',
};

// A piece's own name picks the drawing when it is telling, its category otherwise.
const named: [RegExp, string][] = [
  [/skirt/i, '<path d="M72 44h56l26 156H46z"/><path d="M70 58h60M92 60l-8 140M108 60l8 140" class="l"/>'],
  [/scarf|shawl/i, '<path d="M66 50q34-20 68 0 6 26-14 34l12 116h-32l-8-104-10 88H52l12-96q-10-14 2-38z"/><path d="M66 50q22 24 54 34M54 168h28M102 184h28" class="l"/>'],
  [/belt/i, '<path d="M30 108h140v24H30z"/><path d="M52 100h26v40H52zM60 120h22M110 120h2M126 120h2M142 120h2" class="l"/>'],
  [/knit|sweater|jumper|hoodie|cardigan|roll neck|turtle|long.?sleeve|(?<!t-)(?<!dress )shirt(?! ?dress)|blouse|oxford/i, '<path d="M78 44q22 18 44 0l28 16 16 116-22 4-12-80v104H68V100l-12 80-22-4 16-116z"/><path d="M78 44q22 18 44 0M68 192h64M36 164l22 4M164 164l-22 4" class="l"/>'],
];
const shapes: [RegExp, string][] = [
  [/outer|coat|jacket/i, '<path d="M78 46l22 14 22-14 34 20 14 92-20 4-10-52v96H60v-96l-10 52-20-4 14-92z"/><path d="M100 60v146M84 62l16 40 16-40" class="l"/><path d="M88 120h2M88 144h2M112 120h2M112 144h2" class="d"/>'],
  [/dress|jumpsuit/i, '<path d="M76 40l10 0q14 18 28 0h10l6 34-10 30 32 100H48l32-100-10-30z"/><path d="M80 104h40" class="l"/>'],
  [/bottom|trouser|jean|skirt|short/i, '<path d="M66 40h68l10 164h-34l-10-104-10 104H56z"/><path d="M65 56h70M100 56v44" class="l"/>'],
  [/shoe|boot|sneaker/i, '<path d="M34 96q14 12 34 6 24 34 66 38 34 4 34 24v8H34z"/><path d="M34 160h134M84 112l12-8M96 122l12-8M110 131l10-8" class="l"/>'],
  [/access|bag|hat|belt|scarf|jewel/i, '<path d="M48 104h104l10 92H38z"/><path d="M72 104q0-50 28-50t28 50M44 132h112" class="l"/>'],
  [/./, '<path d="M76 46q24 22 48 0l40 22-14 40-20-8v104H70V100l-20 8-14-40z"/><path d="M76 46q24 22 48 0" class="l"/>'],
];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const plain = ['Sand', 'Indigo', 'Olive', 'Cream', 'Grey', 'Cognac', 'Navy', 'Oat'];

/** A drawing that stands in until a piece has a photo. */
export function drawing(name: string, category: string, colour: string | undefined, seed: string) {
  const said = Object.keys(colours).find((c) => new RegExp(`\\b${c}\\b`, 'i').test(name));
  const fill = colours[colour || said || ''] ?? colours[plain[hash(seed) % plain.length]];
  const shape = (named.find(([re]) => re.test(name)) ?? shapes.find(([re]) => re.test(category || 'top'))!)[1];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 240"><style>path{fill:${fill};stroke:#171813;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.l{fill:none;stroke-opacity:.45}.d{stroke-width:4}</style><rect width="200" height="240" fill="#E3DDCF"/><ellipse cx="100" cy="214" rx="62" ry="6" fill="#171813" opacity=".08"/>${shape}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
