import { useSyncExternalStore } from 'react';
import { CapacitorHttp, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { native } from './native';
import { site } from './site';

/** New versions of the Android app. The website needs none of this: opening it brings the newest one. */
export interface Release { version: string; size: number; sha256: string; news: string[] }
interface Kept { /** When the website was last asked. */ at?: number; found?: Release; /** A version someone doesn't want to hear about on Today. */ later?: string; off?: boolean; /** When Android was asked for its permission, which can close the app. */ going?: number }

const AppUpdate = registerPlugin<{
  state: () => Promise<{ allowed: boolean }>; get: (o: { sha256: string }) => Promise<void>; stop: () => Promise<void>; open: () => Promise<void>;
  addListener: (name: 'progress', f: (e: { percent: number }) => void) => Promise<PluginListenerHandle>;
}>('AppUpdate');

export const apkPage = `${site}/ClothCare.apk`;
const parts = (v: string) => v.split('.').map(Number);
export const newer = (a: string, b: string) => { const x = parts(a), y = parts(b), i = x.findIndex((n, j) => n !== y[j]); return i >= 0 && x[i]! > y[i]!; };
/** Reads /app.json. Anything that isn't as it should be counts as nothing. */
export function readRelease(x: unknown): Release | undefined {
  const r = x as Partial<Release> | null;
  if (!r || typeof r !== 'object' || !/^\d{1,4}\.\d{1,2}\.\d{1,2}$/.test(String(r.version)) || !/^[0-9a-f]{64}$/.test(String(r.sha256)) || !(Number(r.size) > 0)) return undefined;
  return { version: r.version!, size: Number(r.size), sha256: r.sha256!, news: (Array.isArray(r.news) ? r.news : []).filter((n): n is string => typeof n === 'string' && !!n).slice(0, 6).map((n) => n.slice(0, 160)) };
}

const KEY = 'update', DAY = 20 * 3_600_000;
const listeners = new Set<() => void>();
function load(): Kept {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Kept, found = readRelease(k.found);
    return { ...k, found: found && newer(found.version, __VERSION__) ? found : undefined };
  } catch { return {}; }
}
let kept: Kept = load();
function keep(change: Partial<Kept>) {
  kept = { ...kept, ...change };
  try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* it's asked again next time */ }
  listeners.forEach((f) => f());
}
export const useUpdate = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => kept);
export const later = () => keep({ later: kept.found?.version });
export const lookForUpdates = (on: boolean) => { keep({ off: !on }); if (on) void check(); };

/** Asks the website whether there's a newer version. By itself at most once a day, and nothing goes with the question. */
export async function check(now = false) {
  if (!native || (!now && (kept.off || (kept.at && Date.now() - kept.at < DAY && Date.now() >= kept.at)))) return;
  try {
    const r = await CapacitorHttp.request({ url: `${site}/app.json`, method: 'GET', connectTimeout: 15_000, readTimeout: 15_000 });
    if (r.status !== 200) throw new Error(String(r.status));
    const release = readRelease(typeof r.data === 'string' ? JSON.parse(r.data) : r.data);
    if (!release) throw new Error('Not a release');
    keep({ at: Date.now(), found: newer(release.version, __VERSION__) ? release : undefined });
  } catch { if (now) throw new Error('ClothCare’s website can’t be reached right now. Try again later.'); }
}

const says: Record<string, string> = {
  NOT_ALLOWED: 'Android needs your OK first. Allow ClothCare to install apps, then try again.',
  CHANGED: 'The download didn’t arrive in one piece. Try again in a few minutes.',
  NOT_NEWER: 'That isn’t newer than what you have. Try again in a few minutes.',
  GONE: 'The download is gone. Get it again.',
};
const explain = (e: unknown) => new Error(says[(e as { code?: string }).code ?? ''] ?? 'The download stopped. Check your connection and try again.');

export const allowed = async () => (await AppUpdate.state()).allowed;
/** Downloads the new version. False when someone stopped it. */
export async function getUpdate(release: Release, progress: (percent: number) => void) {
  keep({ going: Date.now() });
  const ear = await AppUpdate.addListener('progress', ({ percent }) => progress(percent));
  try { await AppUpdate.get({ sha256: release.sha256 }); return true; } catch (e) { if ((e as { code?: string }).code === 'STOPPED') return false; throw explain(e); } finally { void ear.remove(); keep({ going: undefined }); }
}
export const stopUpdate = () => void AppUpdate.stop().catch(() => {});
/** Hands it to Android's installer. */
export const openUpdate = async () => { try { await AppUpdate.open(); } catch (e) { throw explain(e); } };

/** Android can close the app when it's allowed to install others. True once, if that just happened. */
export async function cameBack() {
  const { going, found } = kept;
  if (!native || !going) return false;
  keep({ going: undefined });
  return !!found && Date.now() - going < 3 * 60_000 && allowed().catch(() => false);
}

/** Looks when the app opens, and when it comes back to the front. */
export function watchUpdates() {
  if (!native) return;
  void check();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void check(); });
}
