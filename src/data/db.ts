import Dexie, { type EntityTable } from 'dexie';
import { defaults } from './rules';
import type { Account, Entry, Load, Outfit, Photo, Piece, Sent, Settings, Synced, Trip } from './types';

export { defaults, stamp } from './rules';

export const db = new Dexie('clothcare') as Dexie & {
  pieces: EntityTable<Piece, 'id'>;
  photos: EntityTable<Photo, 'id'>;
  /** Photos of worn looks. They have a table of their own, because versions before 0.7.0 throw away every photo that no piece uses, and one may still be open in another tab. */
  snaps: EntityTable<Photo, 'id'>;
  outfits: EntityTable<Outfit, 'id'>;
  entries: EntityTable<Entry, 'id'>;
  loads: EntityTable<Load, 'id'>;
  trips: EntityTable<Trip, 'id'>;
  settings: EntityTable<Settings, 'id'>;
  meta: EntityTable<Account, 'key'>;
  synced: EntityTable<Synced, 'key'>;
  /** Which photos of worn looks the account has. */
  sent: EntityTable<Sent, 'id'>;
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
db.version(3).stores({ snaps: 'id', sent: 'id' });

/** What belongs to the person. The other tables only keep track of syncing, and have to outlive a restore or a wipe so the account hears about it. */
export const wardrobe = () => db.tables.filter((t) => !['meta', 'synced', 'sent'].includes(t.name));

export const getSettings = async (): Promise<Settings> => ({ ...defaults, ...(await db.settings.get('me')) });

/** The sample wardrobe is for looking around, so it never reaches an account. */
export const inSample = async () => (await db.settings.get('me'))?.sample === true;

export const saveSettings = async (patch: Partial<Omit<Settings, 'id'>>) =>
  db.transaction('rw', db.settings, async () => {
    await db.settings.put({ ...(await getSettings()), ...patch, updatedAt: Date.now() });
  });
