import { useEffect, useState } from 'react';
import type { Place } from '../data/types';
import { forecast, type Forecast } from './forecast';

export type { Forecast } from './forecast';

const pending = new Map<string, Promise<Forecast>>();

/** The forecast for a place, or undefined while loading, offline, or with no place set. */
export function useWeather(place?: Place) {
  const [data, setData] = useState<Forecast>();
  const key = place && `${place.lat},${place.lon}`;
  useEffect(() => {
    setData(undefined);
    if (!place || !key) return;
    let live = true;
    const job = pending.get(key) ?? forecast(place).finally(() => pending.delete(key));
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
