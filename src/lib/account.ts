import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { clearEverything } from '../data/actions';
import { here } from '../data/days';
import { db, getSettings, inSample, saveSettings } from '../data/db';
import { changes, forgetAccount, joinAccount, leaveAccount, Stopped, sync } from '../data/sync';
import * as cloud from './cloud';
import { forgetKeys } from './ai';
import { photoArrived } from './photos';
import { clearSample } from './sample';

/** `again`: the sign-in ran out. `stuck`: something unexpected, which is tried again anyway. */
export type SyncState = 'idle' | 'busy' | 'offline' | 'again' | 'stuck';
let state: SyncState = 'idle';
let reason = '';
const listeners = new Set<() => void>();
const set = (next: SyncState, why = '') => { if (next === state && why === reason) return; state = next; reason = why; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** The account this device is signed in to, and how syncing is going. Undefined while loading, null without one. */
export function useAccount() {
  const row = useLiveQuery(async () => (await db.meta.get('account')) ?? null, []);
  const now = useSyncExternalStore(subscribe, () => state);
  if (!row || row.out) return row && null;
  return { id: row.id, email: row.email, google: !!row.google, at: row.at, state: now, reason };
}

/** The time zone is noted once per visit. Checking more often would have two devices in different places keep changing it. */
let placed = false;
/** The sign-in this visit has made sure of. */
let sure = '';
let running: Promise<void> | undefined;
/** Runs one pass, or joins the one that is going. Only one tab does the work at a time. */
export function syncNow(onlyIfChanged = false): Promise<void> {
  return (running ??= (async () => {
    const account = await db.meta.get('account');
    if (!account || account.out) return;
    if (onlyIfChanged && !(await changes()).length) return;
    // Most passes are over in a moment, and saying so each time would only flicker.
    const slow = setTimeout(() => set('busy'), 600);
    try {
      if (sure !== account.id) { await cloud.check(); sure = account.id; }
      await navigator.locks.request('clothcare-sync', () => sync(cloud.server(account.id), { onPhoto: photoArrived }));
      clearTimeout(slow);
      set('idle');
      if (!placed && !(await inSample())) { placed = true; if ((await getSettings()).zone !== here()) await saveSettings({ zone: here() }); }
    } catch (e) {
      clearTimeout(slow);
      if (e instanceof Stopped) set('idle');
      else if (e instanceof cloud.Offline) set('offline');
      else if (e instanceof cloud.SignedOut) set('again');
      else { console.error(e); set('stuck', e instanceof Error && e.name === 'Error' ? e.message : 'Something went wrong while syncing. It will be tried again.'); }
    }
  })().finally(() => { running = undefined; }));
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Called whenever the wardrobe changes. Waits for a pause, so a burst of taps goes across in one go. */
export const syncSoon = () => {
  clearTimeout(timer);
  timer = setTimeout(() => { if (running) void running.then(syncSoon); else if (state !== 'again') void syncNow(true); }, 1500);
};

let line: { id: string; stop: () => void } | undefined;
/** Keeps a line open to the account while the app is on screen, so changes from other devices show up at once. */
async function listen() {
  const account = await db.meta.get('account');
  const id = account && !account.out && state !== 'again' && document.visibilityState === 'visible' ? account.id : undefined;
  if (line?.id === id) return;
  line?.stop();
  line = undefined;
  if (!id) return;
  const mine = (line = { id, stop: () => {} });
  const stop = await cloud.listen(id, (seq) => void (async () => {
    // A pass that is already going may have looked just before this change.
    await running;
    if (seq > ((await db.meta.get('account'))?.cursor ?? Infinity)) void syncNow();
  })()).catch(() => undefined);
  if (!stop) { if (line === mine) line = undefined; } else if (line === mine) mine.stop = stop; else stop();
}

/** A second look now and then, for when the line drops without anyone noticing. */
const EVERY = 20_000;
/** Looks for changes from other devices: on opening, on coming back, and while on screen. */
export function keepSynced() {
  const look = () => { if (document.visibilityState === 'visible' && navigator.onLine && state !== 'again') { void syncNow(); void listen(); } };
  look();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') look(); else { void listen(); if (timer) { clearTimeout(timer); void syncNow(true); } } });
  addEventListener('online', look);
  setInterval(look, EVERY);
}

/** Signs in or signs up, then brings the two wardrobes together. */
export async function enterAccount(how: 'signUp' | 'signIn', email: string, password: string) {
  await enterWith(await cloud[how](email, password));
}
/** Sets a new password with a recovery code, and signs in with it. */
export async function enterByRecovery(email: string, code: string, password: string) {
  await cloud.recover(email, code, password);
  await enterAccount('signIn', email, password);
}
/** Signs in with an emailed code. True when that made the account. */
export async function enterByCode(email: string, code: string) {
  const { fresh, ...user } = await cloud.takeCode(email, code);
  await enterWith(user);
  return fresh;
}
/** `google`: signed in through Google, so there may be no password. */
export async function enterWith(user: cloud.User, google = false) {
  if (await inSample()) await clearSample();
  await joinAccount(user.id, user.email, google);
  set('idle');
  await running;
  void syncNow();
  void listen();
}

async function settled(what: string) {
  await syncNow();
  if (state === 'offline' || state === 'again' || state === 'stuck' || (!(await inSample()) && (await changes()).length)) throw new Error(what);
}

/** With `wipe` the wardrobe leaves this device, but only once the account has all of it. */
export async function leave(wipe: boolean) {
  if (wipe) await settled('Some changes haven’t reached your account yet, so nothing was removed. Try again once you’re online.');
  // Keys for the AI features belong to whoever is leaving, too.
  if (wipe) { await forgetAccount(true); forgetKeys(); } else await leaveAccount();
  set('idle');
  void listen();
  await cloud.signOut().catch(() => {});
}

export async function closeAccount() {
  const account = await db.meta.get('account');
  if (!account) return;
  await cloud.deleteAccount(account.id);
  await forgetAccount(false);
  set('idle');
  void listen();
}

/** Empties the wardrobe, and the account with it. */
export async function wipeEverything() {
  await clearEverything();
  forgetKeys();
  void syncNow();
}
export const { apps, disconnect } = cloud;

/** When this account's recovery code was made: null without one, undefined until the account has said. */
let made: { id: string; at?: string | null; put?: boolean } | undefined;
const hears = new Set<() => void>();
const know = (id: string, at?: string | null) => { made = { ...(made?.id === id && made), id, at }; hears.forEach((f) => f()); };
const PUT = 'code-later';
/** The recovery code of the account this device is signed in to with a password. `later` is set once they've put it off. */
export function useRecovery() {
  const account = useAccount(), codes = useByCode();
  const now = useSyncExternalStore((f) => { hears.add(f); return () => { hears.delete(f); }; }, () => made);
  const id = account && !account.google && account.state !== 'again' && codes === false ? account.id : undefined;
  useEffect(() => { if (id && made?.id !== id) { know(id); void cloud.codeMade().then((at) => know(id, at), () => { made = undefined; }); } }, [id, account?.at]);
  if (!id || now?.id !== id || now.at === undefined) return undefined;
  let later = false;
  try { later = localStorage.getItem(PUT) === id; } catch { /* private mode */ }
  return { at: now.at, later: later || !!now.put, putOff: () => { try { localStorage.setItem(PUT, id); } catch { /* private mode */ } made = { ...now, put: true }; hears.forEach((f) => f()); } };
}
/** Makes a new recovery code. It's shown this once. */
export async function newRecoveryCode() {
  const account = await db.meta.get('account');
  if (!account) throw new cloud.SignedOut();
  const code = await cloud.makeCode();
  know(account.id, new Date().toISOString());
  return code;
}
/** Whether they'd be locked out without a new code. Not knowing counts as no. */
export const lacksCode = async () => { try { return !(await db.meta.get('account'))?.google && !(await cloud.byCode()) && (await cloud.codeMade()) === null; } catch { return false; } };
/** The old recovery code ends with the old password. */
export async function changePassword(password: string) {
  await cloud.changePassword(password);
  const account = await db.meta.get('account');
  if (account) know(account.id, null);
}

/** Whether signing in is by emailed code. Undefined until the project has said so. */
export function useByCode() {
  const [on, setOn] = useState<boolean>();
  useEffect(() => { let live = true; void cloud.byCode().then((x) => { if (live) setOn(x); }, () => {}); return () => { live = false; }; }, []);
  return on;
}
