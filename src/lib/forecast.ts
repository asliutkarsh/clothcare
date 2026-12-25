import type { Day, Place } from '../data/types';

export interface Forecast {
  at: number;
  temp: number;
  code: number;
  /** From yesterday on. `dry` is how much water the day takes out of the ground, in mm: sun, wind, warmth and dry air in one number. */
  days: Record<Day, { min: number; max: number; code: number; rain: number; dry?: number; wind?: number }>;
}

const HOUR = 3_600_000;
/** How warm a day is while people are out and about. */
export const daytime = (w: { min: number; max: number }) => (w.min + w.max * 2) / 3;
/** What was last heard about the weather there today, without asking again. */
export function cached(place: Place): Forecast | undefined {
  try {
    const hit = JSON.parse(localStorage.getItem(`weather:${place.lat.toFixed(2)},${place.lon.toFixed(2)}`) ?? 'null') as Forecast | null;
    return hit && Date.now() - hit.at < 12 * HOUR ? hit : undefined;
  } catch { return undefined; }
}
/** The weather for the next two weeks. Asked for once an hour where there is somewhere to keep it. */
export async function forecast(place: Place): Promise<Forecast> {
  const at = `${place.lat.toFixed(2)},${place.lon.toFixed(2)}`;
  const key = `weather:${at}`;
  try {
    const hit = JSON.parse(localStorage.getItem(key) ?? 'null') as Forecast | null;
    if (hit && Date.now() - hit.at < HOUR) return hit;
  } catch { /* a broken cache entry is just refetched */ }
  const [latitude, longitude] = at.split(',');
  const q = new URLSearchParams({
    latitude, longitude, timezone: 'auto', forecast_days: '16', past_days: '1', current: 'temperature_2m,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,et0_fao_evapotranspiration,wind_speed_10m_max',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
  if (!res.ok) throw new Error(`Weather service answered ${res.status}`);
  const { current, daily } = await res.json();
  const days: Forecast['days'] = {};
  daily.time.forEach((d: Day, i: number) => {
    days[d] = { min: Math.round(daily.temperature_2m_min[i]), max: Math.round(daily.temperature_2m_max[i]), code: daily.weather_code[i], rain: daily.precipitation_probability_max[i] ?? 0, dry: daily.et0_fao_evapotranspiration?.[i] ?? undefined, wind: daily.wind_speed_10m_max?.[i] ?? undefined };
  });
  const out = { at: Date.now(), temp: Math.round(current.temperature_2m), code: current.weather_code, days };
  try { localStorage.setItem(key, JSON.stringify(out)); } catch { /* storage full: work without a cache */ }
  return out;
}
