import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSettings } from '../data/db';
import { today, weekOf } from '../data/days';
import { wearsByPiece, type Wear } from '../data/stats';
import { syncSoon } from './account';
import { remindSoon } from './reminder';
import type { Day, Entry, Load, Outfit, Piece, Settings, Trip } from '../data/types';

export interface Data {
  /** Everything owned. */
  pieces: Piece[];
  /** What is here to wear or wash: owned, and not lent out, in repair or stored. */
  home: Piece[];
  /** Things to maybe buy, the longest wanted first. */
  wishes: Piece[];
  outfits: Outfit[];
  /** Oldest day first. */
  entries: Entry[];
  loads: Load[];
  trips: Trip[];
  settings: Settings;
  piece: Map<string, Piece>;
  outfit: Map<string, Outfit>;
  byDay: Map<Day, Entry[]>;
  wears: Map<string, Wear>;
  /** Wears per saved outfit. */
  looks: Map<string, Wear>;
  week: Day[];
}

const Ctx = createContext<Data | null>(null);
export const useData = () => useContext(Ctx)!;

/** Re-renders at midnight, so "today" stays right in an app left open. */
function useToday() {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const check = () => setDay(today());
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, []);
  return day;
}

const read = async () => ({
  pieces: await db.pieces.toArray(), outfits: await db.outfits.toArray(), entries: await db.entries.orderBy('day').toArray(),
  loads: await db.loads.orderBy('finishedAt').toArray(), trips: await db.trips.orderBy('start').toArray(), settings: await getSettings(),
});

/** Everything the screens read, worked out from the stored rows. */
function shape(raw: Awaited<ReturnType<typeof read>>, day: Day): Data {
  const byDay = new Map<Day, Entry[]>();
  const looks = new Map<string, Wear>();
  for (const e of raw.entries) {
    byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
    if (e.kind === 'worn' && e.outfitId) looks.set(e.outfitId, { count: (looks.get(e.outfitId)?.count ?? 0) + 1, last: e.day });
  }
  const pieces = raw.pieces.filter((p) => !p.archived);
  return {
    ...raw, byDay, looks, pieces,
    home: pieces.filter((p) => !p.away),
    wishes: raw.pieces.filter((p) => p.wish).sort((a, b) => a.wish!.on.localeCompare(b.wish!.on) || a.createdAt - b.createdAt),
    piece: new Map(raw.pieces.map((p) => [p.id, p])),
    outfit: new Map(raw.outfits.map((o) => [o.id, o])),
    wears: wearsByPiece(raw.entries),
    week: weekOf(day, raw.settings.weekStartsMonday),
  };
}
export const readData = async (day = today()) => shape(await read(), day);

export function DataProvider({ children, loading }: { children: ReactNode; loading: ReactNode }) {
  const day = useToday();
  const raw = useLiveQuery(read, []);
  useEffect(() => { if (raw) syncSoon(); }, [raw]);
  const data = useMemo(() => raw && shape(raw, day), [raw, day]);
  useEffect(() => { if (data) remindSoon(data); }, [data]);
  return data ? <Ctx value={data}>{children}</Ctx> : loading;
}

export const useWide = () => {
  const query = '(min-width: 900px)';
  const [wide, setWide] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
};

/** Pieces of a look that still exist, in order. */
export const lookPieces = (ids: string[], d: Data) => ids.map((id) => d.piece.get(id)).filter((p) => p !== undefined);
export const nextPlan = (outfitId: string, d: Data) => d.entries.find((e) => e.kind === 'planned' && e.outfitId === outfitId && e.day >= today());
