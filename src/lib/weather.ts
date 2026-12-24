import { useEffect, useState } from 'react';
import type { Day, Place } from '../data/types';

export interface Forecast {
  at: number;
  temp: number;
  code: number;
  days: Record<Day, { min: number; max: number; code: number; rain: number }>;
}

const HOUR = 3_600_000;
const pending = new Map<string, Promise<Forecast>>();

async function load(place: Place): Promise<Forecast> {
  const at = `${place.lat.toFixed(2)},${place.lon.toFixed(2)}`;
  const key = `weather:${at}`;
  try {
    const hit = JSON.parse(localStorage.getItem(key) ?? 'null') as Forecast | null;
    if (hit && Date.now() - hit.at < HOUR) return hit;
  } catch { /* a broken cache entry is just refetched */ }
  const [latitude, longitude] = at.split(',');
  const q = new URLSearchParams({
    latitude, longitude, timezone: 'auto', forecast_days: '16', current: 'temperature_2m,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
  if (!res.ok) throw new Error(`Weather service answered ${res.status}`);
  const { current, daily } = await res.json();
  const days: Forecast['days'] = {};
  daily.time.forEach((d: Day, i: number) => {
    days[d] = { min: Math.round(daily.temperature_2m_min[i]), max: Math.round(daily.temperature_2m_max[i]), code: daily.weather_code[i], rain: daily.precipitation_probability_max[i] ?? 0 };
  });
  const out = { at: Date.now(), temp: Math.round(current.temperature_2m), code: current.weather_code, days };
  try { localStorage.setItem(key, JSON.stringify(out)); } catch { /* storage full: work without a cache */ }
  return out;
}

/** The forecast for a place, or undefined while loading, offline, or with no place set. */
export function useWeather(place?: Place) {
  const [data, setData] = useState<Forecast>();
  const key = place && `${place.lat},${place.lon}`;
  useEffect(() => {
    setData(undefined);
    if (!place || !key) return;
    let live = true;
    const job = pending.get(key) ?? load(place).finally(() => pending.delete(key));
    pending.set(key, job);
    job.then((f) => live && setData(f), () => {});
    return () => { live = false; };
  }, [key]);
  return data;
}

export async function findPlaces(name: string): Promise<(Place & { detail: string })[]> {
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name, count: '5', language: 'en' })}`);
  if (!res.ok) throw new Error('Place search isn’t available right now.');
  const { results = [] } = await res.json();
  return results.map((r: { name: string; latitude: number; longitude: number; admin1?: string; country?: string }) => ({
    name: r.name, lat: r.latitude, lon: r.longitude, detail: [r.admin1, r.country].filter(Boolean).join(', '),
  }));
}

export const skyIcon = (code: number) =>
  code <= 1 ? 'sun' : code === 2 ? 'cloud-sun' : code === 3 ? 'cloud' : code <= 48 ? 'fog' : (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow' : 'rain';
export const skyWord = (code: number) =>
  code === 0 ? 'Clear' : code === 1 ? 'Mostly clear' : code === 2 ? 'Partly cloudy' : code === 3 ? 'Cloudy' : code <= 48 ? 'Fog' : code <= 57 ? 'Drizzle' : code <= 67 ? 'Rain' : code <= 77 ? 'Snow' : code <= 82 ? 'Showers' : code <= 86 ? 'Snow showers' : 'Thunderstorms';
