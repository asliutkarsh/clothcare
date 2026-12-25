import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { enterWith } from './account';
import { fromGoogle, googlePage, type User } from './cloud';
import { native } from './native';

/** What someone was doing when they left for Google. `request` is an assistant's, which they were about to answer. */
interface Trip { from: string; request?: string }
const KEY = 'clothcare-google';

/** Leaves for Google. Android opens it in the browser, because Google doesn't allow signing in inside an app. */
export async function toGoogle(trip: Trip, email?: string) {
  const url = await googlePage(!!trip.request, email);
  localStorage.setItem(KEY, JSON.stringify(trip));
  if (native) await Browser.open({ url }); else location.assign(url);
}

/** Calls back when someone returns without having signed in, so the button can be used again. */
export function onReturn(f: () => void) {
  if (native) { const l = Browser.addListener('browserFinished', f); return () => void l.then((h) => h.remove()); }
  const shown = (e: PageTransitionEvent) => { if (e.persisted) f(); };
  addEventListener('pageshow', shown);
  return () => removeEventListener('pageshow', shown);
}

/** The trip someone is coming back from, and where it leads. Each counts once, so opening the address again does nothing. */
export function tripBack() {
  const saved = localStorage.getItem(KEY);
  localStorage.removeItem(KEY);
  if (native) void Browser.close().catch(() => {});
  if (!saved) return undefined;
  const { from, request } = JSON.parse(saved) as Trip;
  return { visiting: !!request, to: request ? `/connect/allow?authorization_id=${encodeURIComponent(request)}` : from };
}
/** Finishes the sign-in with what Google's page sent back. Returns nothing if they changed their mind there. */
export async function land(visiting: boolean, q: URLSearchParams): Promise<User | undefined> {
  const code = q.get('code');
  if (!code && q.get('error') === 'access_denied') return undefined;
  if (!code) throw new Error('Google couldn’t sign you in. Try again, or use your email.');
  const user = await fromGoogle(visiting, code);
  if (!visiting) await enterWith(user, true);
  return user;
}

/** On Android the browser hands back by opening the app, which may have been closed in the meantime. */
export function onAppOpened(go: (to: string) => void) {
  if (!native) return;
  const open = (url?: string) => { if (url?.startsWith('app.clothcare.wardrobe://signed-in') && localStorage.getItem(KEY)) go(`/signed-in${new URL(url).search}`); };
  void App.addListener('appUrlOpen', ({ url }) => open(url));
  void App.getLaunchUrl().then((l) => open(l?.url));
}
