import { db, defaults, wardrobe } from './db';
import type { Challenge, Entry, Load, Outfit, Photo, Piece, Settings, Trip } from './types';

const VERSION = 4;
const tables = ['pieces', 'outfits', 'entries', 'loads', 'trips'] as const;

export interface Backup {
  app: 'clothcare';
  version: number;
  exportedAt: string;
  pieces: Piece[];
  outfits: Outfit[];
  entries: Entry[];
  loads: Load[];
  trips: Trip[];
  settings?: Settings;
  /** Of pieces and of worn looks. */
  photos: (Omit<Photo, 'data'> & { data: string })[];
}

const toBase64 = (buf: ArrayBuffer) => {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

export async function exportBackup(includePhotos = true): Promise<Backup> {
  return db.transaction('r', wardrobe(), async () => ({
    app: 'clothcare', version: VERSION, exportedAt: new Date().toISOString(),
    pieces: await db.pieces.toArray(), outfits: await db.outfits.toArray(), entries: await db.entries.toArray(),
    loads: await db.loads.toArray(), trips: await db.trips.toArray(), settings: await db.settings.get('me'),
    photos: includePhotos ? [...(await db.photos.toArray()), ...(await db.snaps.toArray())].map((p) => ({ ...p, data: toBase64(p.data) })) : [],
  }));
}

const isRow = (r: unknown): r is Record<string, unknown> =>
  typeof r === 'object' && r !== null && typeof (r as { id?: unknown }).id === 'string' && (r as { id: string }).id !== '';
const isDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isIds = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');

const isWish = (v: unknown) => v === undefined || (typeof v === 'object' && v !== null && isDay((v as Record<string, unknown>).on));
const isAway = (v: unknown) => v === undefined || (typeof v === 'object' && v !== null && isDay((v as Record<string, unknown>).since) && ['lent', 'repair', 'stored'].includes((v as Record<string, unknown>).how as string));

const isLabel = (v: unknown) => v === undefined || (typeof v === 'object' && v !== null && ['machine', 'hand', 'dry'].includes((v as Record<string, unknown>).how as string));
const isMend = (v: unknown) => v === undefined || (typeof v === 'object' && v !== null && typeof (v as Record<string, unknown>).what === 'string' && isDay((v as Record<string, unknown>).on));
const among = (v: unknown, list: string[]) => v === undefined || list.includes(v as string);
const isFeel = (v: unknown) => { if (v === undefined) return true; const f = v as Record<string, unknown> | null; return typeof f === 'object' && f !== null && among(f.warmth, ['cold', 'right', 'warm']) && among(f.love, ['yes', 'fine', 'no']) && (f.temp === undefined || typeof f.temp === 'number'); };
const isGame = (v: unknown): v is Challenge => typeof v === 'object' && v !== null && ['ten', 'fresh', 'forgotten'].includes((v as Challenge).kind) && isDay((v as Challenge).start) && isIds((v as Challenge).pieceIds);

const checks: Record<(typeof tables)[number] | 'photos', (r: Record<string, unknown>) => boolean> = {
  pieces: (r) => typeof r.name === 'string' && typeof r.category === 'string' && ['clean', 'press', 'dirty'].includes(r.status as string) && isIds(r.tags) && isIds(r.photoIds) && isWish(r.wish) && isAway(r.away) && isLabel(r.label) && isMend(r.mend),
  outfits: (r) => typeof r.name === 'string' && isIds(r.pieceIds) && isIds(r.tags),
  entries: (r) => isDay(r.day) && ['planned', 'worn'].includes(r.kind as string) && isIds(r.pieceIds) && (r.photo === undefined || typeof r.photo === 'string') && isFeel(r.feel),
  loads: (r) => isIds(r.pieceIds) && typeof r.finishedAt === 'number',
  trips: (r) => typeof r.city === 'string' && isDay(r.start) && isDay(r.end) && Array.isArray(r.days) && Array.isArray(r.packing),
  photos: (r) => typeof r.data === 'string' && /^image\/(jpeg|png|webp)$/.test(r.type as string),
};

/** Reads and checks a backup without changing anything, so the person can see what is in it first. */
export function readBackup(text: string): Backup {
  let data: Backup;
  try { data = JSON.parse(text); } catch { throw new Error('This file isn’t valid JSON.'); }
  if (data?.app !== 'clothcare') throw new Error('This isn’t a ClothCare backup.');
  if (typeof data.version !== 'number' || data.version > VERSION) throw new Error('This backup is from a newer version of ClothCare. Update the app first.');
  for (const name of [...tables, 'photos'] as const) {
    const rows: unknown = data[name] ?? [];
    if (!Array.isArray(rows) || !rows.every((r) => isRow(r) && checks[name](r))) throw new Error(`This backup is damaged: its ${name} can’t be read.`);
  }
  return data;
}

/** Replaces everything on this device, and then in the account if there is one. If any part fails, nothing changes. */
export async function restoreBackup(b: Backup) {
  const photos = (b.photos ?? []).map((p) => ({ ...p, data: fromBase64(p.data) }));
  await db.transaction('rw', wardrobe(), async () => {
    // A backup made without photos keeps the ones already here for the same pieces and days.
    const worn = new Set((b.entries ?? []).flatMap((e) => e.photo ?? []));
    const kept = photos.length ? [] : await db.photos.where('id').anyOf(b.pieces.flatMap((p) => p.photoIds)).toArray();
    const keptWorn = photos.length ? [] : await db.snaps.where('id').anyOf([...worn]).toArray();
    await Promise.all(wardrobe().map((t) => t.clear()));
    for (const name of tables) await db.table(name).bulkAdd(b[name] ?? []);
    await db.photos.bulkAdd([...photos.filter((p) => !worn.has(p.id)), ...kept]);
    await db.snaps.bulkAdd([...photos.filter((p) => worn.has(p.id)), ...keptWorn]);
    // A challenge that can't be read isn't worth losing the rest for.
    if (b.settings) await db.settings.put({ ...defaults, ...b.settings, challenge: isGame(b.settings.challenge) ? b.settings.challenge : undefined, id: 'me' });
  });
}
