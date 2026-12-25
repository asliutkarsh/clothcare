import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { colours } from './colours';
import { readPrice } from './format';
import { slotOf } from './mix';
import { native } from './native';
import { readLink } from './wish';

/** What another app handed over: photos, a link to a shop, or both. */
export interface Shared { photos: File[]; title: string; text: string }
interface FromPhone { files?: { path: string; type: string; name: string }[]; title?: string; text?: string }
const ShareIn = registerPlugin<{ take: () => Promise<FromPhone>; addListener: (name: 'shared', f: () => void) => Promise<PluginListenerHandle> }>('ShareIn');

let here: Shared | undefined;
/** Photos on their way to the screen that uses them. They are handed over once. */
let photos: File[] = [];
export const giveIncoming = (list: File[]) => { photos = list; };
export const takeIncoming = () => { const list = photos; photos = []; return list; };
/** What a form is told when something shared opens it. */
export interface Arrival { shared?: boolean; start?: { name?: string; colour?: string; price?: number; link?: string } }
/** The category a name points to, out of the ones this person has. */
export function guessCategory(name: string | undefined, categories: string[]): string {
  const slot = name && slotOf({ name, category: '' });
  return (slot && categories.find((c) => slotOf({ name: '', category: c }) === slot)) || '';
}

/** On Android, opens the screen that asks what to do whenever another app shares something. */
export function onShared(go: (to: string) => void) {
  if (!native) return;
  const look = async () => {
    const got = await ShareIn.take(), files = got.files ?? [];
    if (!files.length && !got.text) return;
    here = {
      title: got.title ?? '', text: got.text ?? '',
      photos: await Promise.all(files.map(async (f) => new File([await (await fetch(Capacitor.convertFileSrc(f.path))).blob()], f.name || 'photo.jpg', { type: f.type }))),
    };
    go(`/shared?n=${Date.now()}`);
  };
  void ShareIn.addListener('shared', () => void look());
  void look();
}

/** What was shared last, or nothing. The website finds it where the service worker left it. */
export async function takeShared(): Promise<Shared | undefined> {
  if (here) { const got = here; here = undefined; return got; }
  if (native || !('caches' in globalThis) || !(await caches.has('shared-in'))) return undefined;
  const box = await caches.open('shared-in'), note = await box.match('/shared/note');
  if (!note) return undefined;
  const list = (await box.keys()).filter((k) => /\/shared\/\d+$/.test(k.url)).sort((a, b) => Number(a.url.split('/').at(-1)) - Number(b.url.split('/').at(-1)));
  const files = await Promise.all(list.map(async (k) => { const r = (await box.match(k))!, blob = await r.blob(); return new File([blob], decodeURIComponent(r.headers.get('X-Name') ?? '') || 'photo.jpg', { type: r.headers.get('Content-Type') ?? blob.type }); }));
  await caches.delete('shared-in');
  return { ...(await note.json() as { title: string; text: string }), photos: files };
}

const shop = /\s+(?:\||–|—|·|•|:|-)\s+/;
// A sign can stand for more than one currency, so a price counts when it could be in the person's own.
const signs: [RegExp, RegExp][] = [[/₹|rs|inr/i, /INR/], [/\$|usd|cad|aud/i, /USD|CAD|AUD|NZD|SGD|HKD|MXN|BRL/], [/€|eur/i, /EUR/], [/£|gbp/i, /GBP/], [/¥/, /JPY|CNY/], [/aed/i, /AED/], [/kr/i, /SEK|NOK|DKK/], [/zł/i, /PLN/]];

/** Reads what a shop's share text is about: "Check out this Navy Linen Shirt on Myntra! https://…". */
export function readShare({ title, text }: Pick<Shared, 'title' | 'text'>, currency: string): { link?: string; name: string; price?: number; colour?: string } {
  const found = `${text} ${title}`.match(/https?:\/\/[^\s<>"']+/i)?.[0].replace(/[).,!?\]]+$/, '');
  const link = found && readLink(found);
  const money = `${title} ${text.replace(found ?? '', ' ')}`.match(/(?:[₹$€£¥]|\b(?:Rs\.?|INR|USD|EUR|GBP|AED|AUD|CAD))\s?(\d[\d.,]*)|(\d[\d.,]*)\s?(?:€|₹|£|kr\b|zł)/i);
  const theirs = money && signs.find(([sign]) => sign.test(money[0]))?.[1].test(currency);
  const price = theirs ? readPrice((money[1] ?? money[2]).replace(/[.,]+$/, '')) : undefined;
  const clean = (s: string) => s.replace(/https?:\/\/\S+/gi, ' ').replace(/^\W*(?:(?:hey|hi|wow)\b\W*)?(?:(?:please\s+)?(?:check(?:\s+this)?\s+out|check|look at|take a look at|have a look at|i found|found|see|buy|shop|love)\b\s*)(?:(?:this|these|the)\b\s*)?/i, '').replace(/\s+(?:on|at|from|for|by|in|only)\s+(?:the\s+)?(?:[A-Z₹$€£][\w.&'’-]*|Rs\.?).*$/, '').replace(/\s+/g, ' ').trim();
  // Shops put the product first or last around their own name, so the part that names a garment wins.
  const parts = [title, text].flatMap((s) => clean(s).split(shop)).map((s) => clean(s).replace(/^[\s"“'‘]+|[\s"”'’!.,:]+$/g, '')).filter((s) => /[a-z]/i.test(s));
  const name = (parts.find((s) => slotOf({ name: s, category: '' })) ?? parts[0] ?? '').slice(0, 80).trim();
  const colour = Object.keys(colours).find((c) => new RegExp(`\\b${c}\\b`, 'i').test(name));
  return { link, name, price: price && Number.isFinite(price) && price > 0 ? price : undefined, colour };
}
