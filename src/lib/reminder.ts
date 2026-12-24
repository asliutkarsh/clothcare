import { addDays, daysBetween, fromDay, today } from '../data/days';
import type { Day } from '../data/types';
import { lookName, plural } from './format';
import { native } from './native';
import { lookPieces, type Data } from './store';

/** Kept on this device only: a reminder on the phone doesn't belong on the laptop. */
const KEY = 'reminder', FIRST = 7100, DAYS = 14;
export const reminderAt = (): string | undefined => { try { return localStorage.getItem(KEY) ?? undefined; } catch { return undefined; } };

export interface Nudge { id: number; at: Date; title: string; body: string; to: string }

/** The coming reminders. In the morning they are about today, after noon about tomorrow. They stop after two weeks without opening the app. */
export function nudges(d: Data, time: string, now = new Date()): Nudge[] {
  const [h, m] = time.split(':').map(Number), later = h >= 12 ? 1 : 0, out: Nudge[] = [];
  for (let i = 0; i < DAYS; i++) {
    const day = addDays(today(), i), at = fromDay(day);
    at.setHours(h, m, 0, 0);
    if (at <= now) continue;
    const about: Day = addDays(day, later), word = later ? 'tomorrow' : 'today', Word = later ? 'Tomorrow' : 'Today';
    const entries = d.byDay.get(about) ?? [], plan = entries.find((e) => e.kind === 'planned');
    if (!later && entries.some((e) => e.kind === 'worn')) continue;
    const trip = d.trips.find((t) => t.start === about), left = trip?.packing.filter((p) => !p.packed).length ?? 0;
    const pieces = plan ? lookPieces(plan.pieceIds, d) : [];
    // Care changes from day to day, so it's only worth mentioning for the next plan.
    const waiting = daysBetween(today(), about) < 2 ? pieces.find((p) => p.away || p.status !== 'clean') : undefined;
    const say = trip ? { title: `${trip.name || trip.city}: ${word}`, body: left ? `${plural(left, 'thing')} left to pack.` : 'Everything is packed.', to: `/trips/${trip.id}` }
      : plan ? { title: `${Word}: ${lookName(plan, d.outfit, d.piece)}`, body: waiting ? `${waiting.name} ${waiting.away ? 'isn’t back yet' : waiting.status === 'press' ? 'needs pressing first' : 'needs a wash first'}.` : pieces.map((p) => p.name).join(', '), to: later ? `/calendar?day=${about}` : '/' }
        : { title: `What are you wearing ${word}?`, body: 'Nothing planned yet. Shuffle a look from what’s clean.', to: '/shuffle' };
    out.push({ id: FIRST + i, at, ...say });
  }
  return out;
}

/** Gives back the module, not the plugin: a promise can't hold a plugin, because looking for its `then` counts as calling it. */
const load = () => import('@capacitor/local-notifications');

async function schedule(d: Data) {
  const time = reminderAt(), { LocalNotifications: app } = await load();
  await app.cancel({ notifications: Array.from({ length: DAYS }, (_, i) => ({ id: FIRST + i })) });
  if (!time) return;
  const list = nudges(d, time);
  // Not exact: that needs a permission of its own, and Android would open its settings to ask for it.
  await app.schedule({ notifications: list.map((n) => ({ id: n.id, title: n.title, body: n.body, schedule: { at: n.at, allowWhileIdle: true }, isExactNotification: false, channelId: 'daily', smallIcon: 'ic_stat_clothcare', iconColor: '#2348D8', extra: { to: n.to } })) });
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Rewrites the coming reminders a moment after something changes, so they talk about the wardrobe as it is now. */
export function remindSoon(d: Data) {
  if (!native || !reminderAt()) return;
  clearTimeout(timer);
  timer = setTimeout(() => void schedule(d).catch(console.error), 1500);
}

/** Sets the time, or turns the reminder off. Explains itself when Android won't allow it. */
export async function setReminder(d: Data, time?: string) {
  if (time) {
    const { LocalNotifications: app } = await load();
    if ((await app.requestPermissions()).display !== 'granted') throw new Error('Notifications are off for ClothCare. Turn them on in your phone’s settings, then try again.');
    await app.createChannel({ id: 'daily', name: 'Daily reminder', description: 'What’s planned, or a nudge to plan something', importance: 3 });
    localStorage.setItem(KEY, time);
  } else localStorage.removeItem(KEY);
  await schedule(d);
}

/** Opens the right screen when a reminder is tapped. */
export function onReminderTap(go: (to: string) => void) {
  if (native) void load().then(({ LocalNotifications: app }) => app.addListener('localNotificationActionPerformed', ({ notification }) => { const to: unknown = notification.extra?.to; if (typeof to === 'string' && to.startsWith('/')) go(to); }));
}
