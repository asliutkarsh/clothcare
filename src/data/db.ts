import Dexie, { type EntityTable } from 'dexie';
import type { Account, Entry, Load, Outfit, Photo, Piece, Row, Settings, Synced, Trip } from './types';

export const defaults: Settings = {
  id: 'me', name: '', email: '', currency: 'USD', theme: 'system',
  weekStartsMonday: true, autoCare: true, weatherEdits: true, nudges: true,
  categories: ['Outerwear', 'Tops', 'Bottoms', 'Dresses', 'Shoes', 'Accessories'],
  hiddenInsights: [], sample: false, updatedAt: 0,
};

export const db = new Dexie('clothcare') as Dexie & {
  pieces: EntityTable<Piece, 'id'>;
  photos: EntityTable<Photo, 'id'>;
  outfits: EntityTable<Outfit, 'id'>;
  entries: EntityTable<Entry, 'id'>;
  loads: EntityTable<Load, 'id'>;
  trips: EntityTable<Trip, 'id'>;
  settings: EntityTable<Settings, 'id'>;
  meta: EntityTable<Account, 'key'>;
  synced: EntityTable<Synced, 'key'>;
};

db.version(1).stores({
  pieces: 'id, category, status',
  photos: 'id',
  outfits: 'id',
  entries: 'id, day, outfitId, *pieceIds',
  loads: 'id, finishedAt',
  trips: 'id, start',
  settings: 'id',
});
db.version(2).stores({ meta: 'key', synced: 'key, kind' });

/** What belongs to the person. The other tables only keep track of syncing, and have to outlive a restore or a wipe so the account hears about it. */
export const wardrobe = () => db.tables.filter((t) => t.name !== 'meta' && t.name !== 'synced');

export const stamp = (): Row => {
  const now = Date.now();
  return { id: crypto.randomUUID(), createdAt: now, updatedAt: now };
};

export const getSettings = async (): Promise<Settings> => ({ ...defaults, ...(await db.settings.get('me')) });

/** The sample wardrobe is for looking around, so it never reaches an account. */
export const inSample = async () => (await db.settings.get('me'))?.sample === true;

export const saveSettings = async (patch: Partial<Omit<Settings, 'id'>>) =>
  db.transaction('rw', db.settings, async () => {
    await db.settings.put({ ...(await getSettings()), ...patch, updatedAt: Date.now() });
  });
