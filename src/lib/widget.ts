import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { logWear } from '../data/actions';
import { db } from '../data/db';
import { addDays, today } from '../data/days';
import { lookPieces, type Data } from '../data/shape';
import type { Day, Piece } from '../data/types';
import { cached } from './forecast';
import { lookName } from './format';
import { native } from './native';
import { small } from './poster';
import { todayLook } from './suggest';

export interface WidgetLook { pieceIds: string[]; outfitId?: string }
export interface WidgetDay { day: Day; kicker: string; title: string; detail: string; /** What "Wore it" logs. Without it there is no button. */ look?: WidgetLook; /** Where a tap leads. */ to: string }
interface State { widgets: number; canAdd: boolean; taps: { id: string; day: Day; look: WidgetLook }[] }
const HomeWidget = registerPlugin<{
  state: () => Promise<State>; show: (o: { days: (WidgetDay & { picture?: string })[] }) => Promise<void>; done: (o: { ids: string[] }) => Promise<void>; add: () => Promise<void>;
  addListener: (name: 'open', f: (e: { to?: string }) => void) => Promise<PluginListenerHandle>;
}>('HomeWidget');

/** What the widget says today and on the days after, for as long as the app stays closed. */
export function widgetDays(d: Data, now = today(), temp?: number): (WidgetDay & { pieces: Piece[] })[] {
  return Array.from({ length: 14 }, (_, i) => addDays(now, i)).map((day, i) => {
    const entries = d.byDay.get(day) ?? [];
    // Only today can fall back on a suggestion: what's clean next week can't be known.
    const look = i ? undefined : todayLook(d, temp), entry = look?.entry ?? entries.findLast((e) => e.kind === 'planned'), pieces = look?.pieces ?? (entry ? lookPieces(entry.pieceIds, d) : []);
    if (!pieces.length) return { day, pieces, kicker: 'Nothing planned', title: 'What are you wearing?', detail: 'Tap to shuffle a look from what’s clean.', to: '/shuffle' };
    const worn = look?.kind === 'worn', outfitId = entry?.outfitId ?? look?.outfit?.id, ids = pieces.map((p) => p.id);
    return {
      day, pieces, kicker: worn ? 'Worn today' : look?.kind === 'suggested' ? 'An idea for today' : 'Planned for today', title: entry ? lookName(entry, d.outfit, d.piece) : look!.outfit!.name, detail: pieces.map((p) => p.name).join(', '),
      ...(!worn && { look: { pieceIds: ids, ...(outfitId && d.outfit.has(outfitId) && { outfitId }) } }), to: '/',
    };
  });
}

/** Logs what was tapped on the widget. Pieces that are gone since, or belong to someone else's account, are left out. */
export async function logTaps(taps: State['taps']) {
  for (const { day, look } of taps) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today()) continue;
    const mine = await db.pieces.where('id').anyOf(look.pieceIds).primaryKeys(), outfit = look.outfitId ? await db.outfits.get(look.outfitId) : undefined;
    // The look may have changed since it was on the widget, and then what they saw is what they wore.
    const same = outfit && outfit.pieceIds.length === look.pieceIds.length && outfit.pieceIds.every((id) => look.pieceIds.includes(id));
    if (mine.length) await logWear(day, same ? { outfitId: outfit.id } : { pieceIds: look.pieceIds.filter((id) => mine.includes(id)) });
  }
}

let latest: Data | undefined, timer: ReturnType<typeof setTimeout> | undefined, busy = false, again = false;
async function send() {
  if (!latest) return;
  if (busy) { again = true; return; }
  busy = true;
  try {
    const { widgets, taps } = await HomeWidget.state();
    if (taps.length) {
      await logTaps(taps);
      // Gives the page a moment to read the log again, so the widget doesn't go back to "Wore it" in between.
      await new Promise((ok) => setTimeout(ok, 300));
    }
    const place = latest.settings.place, days = widgetDays(latest, today(), place && cached(place)?.temp);
    // Two pictures are ready for someone who only just adds the widget.
    await HomeWidget.show({ days: await Promise.all(days.map(async ({ pieces, ...day }, i) => ({ ...day, picture: pieces.length && i < (widgets ? 14 : 2) ? await small(pieces).catch(() => undefined) : undefined }))) });
    // Last, so a tap can't get lost. Logging the same look twice in a day counts once.
    if (taps.length) await HomeWidget.done({ ids: taps.map((t) => t.id) });
  } finally { busy = false; if (again) { again = false; widgetSoon(latest); } }
}

/** Brings the widget up to date a moment after something changes. The first time is right away, so a tap on it is in the log before the page is looked at. */
export function widgetSoon(d: Data) {
  if (!native) return;
  const wait = latest ? 1200 : 0;
  latest = d;
  clearTimeout(timer);
  timer = setTimeout(() => void send().catch(console.error), wait);
}

/** Coming back to the app is when taps on the widget are logged, and a tap can ask for a screen. */
export function onWidget(go: (to: string) => void) {
  if (!native) return;
  void HomeWidget.addListener('open', ({ to }) => { if (to === '/shuffle') go(to); else if (to === '/') go('/'); });
  void import('@capacitor/app').then(({ App }) => App.addListener('resume', () => { if (latest) void send().catch(console.error); }));
}

export const widgetState = () => HomeWidget.state();
export const addWidget = () => HomeWidget.add();
