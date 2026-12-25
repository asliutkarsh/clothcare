import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSettings } from '../data/db';
import { today } from '../data/days';
import { shape, type Data } from '../data/shape';
import { syncSoon } from './account';
import { remindSoon } from './reminder';
import { widgetSoon } from './widget';

export { lookPieces, nextPlan, type Data } from '../data/shape';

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

export const readData = async (day = today()) => shape(await read(), day);

export function DataProvider({ children, loading }: { children: ReactNode; loading: ReactNode }) {
  const day = useToday();
  const raw = useLiveQuery(read, []);
  useEffect(() => { if (raw) syncSoon(); }, [raw]);
  const data = useMemo(() => raw && shape(raw, day), [raw, day]);
  useEffect(() => { if (data) { remindSoon(data); widgetSoon(data); } }, [data]);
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

