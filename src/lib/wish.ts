import { addDays, daysBetween, today } from '../data/days';
import type { Piece } from '../data/types';
import { mix, quiet, slotOf, type Slot } from './mix';
import type { Data } from '../data/shape';
import { kin } from './tone';

type Wanted = Pick<Piece, 'id' | 'name' | 'category' | 'colour' | 'price'>;

const garments = [/jeans?/, /trousers?|pants|chinos?|slacks/, /skirt/, /shorts/, /leggings?/, /t[- ]?shirt|tee/, /(?<!\bt[- ])shirt|blouse|oxford/, /knit|sweater|jumper|cardigan|hoodie|sweatshirt|neck/, /vest|tank|cami/, /trench|mac|raincoat/, /coat|parka/, /jacket|gilet/, /blazer/, /dress|jumpsuit/, /sneakers?|trainers?/, /boots?/, /loafers?|brogues?/, /sandals?/, /heels?|pumps?/, /tote|bag|backpack|clutch/, /belt/, /scarf|shawl/, /hat|beanie|cap/, /watch/];
/** What a piece is, from its name. In English that word comes last: a shirt dress is a dress, and a denim jacket is a jacket. */
export function garment(name: string): number | undefined {
  let best: number | undefined, at = -1;
  garments.forEach((re, i) => { for (const m of name.toLowerCase().matchAll(new RegExp(`\\b(?:${re.source})(?:e?s)?\\b`, 'g'))) if (m.index > at || (m.index === at && best === undefined)) { at = m.index; best = i; } });
  return best;
}

const partners: Record<Slot, Slot[]> = { top: ['bottom', 'layer', 'shoes'], bottom: ['top', 'layer', 'shoes'], dress: ['layer', 'shoes'], layer: ['top', 'bottom', 'dress'], shoes: ['top', 'bottom', 'dress'], extra: ['top', 'bottom', 'dress', 'layer'] };
const calm = (c?: string) => !c || quiet.has(c);

export interface Verdict {
  /** The same thing in much the same colour. */
  twins: Piece[];
  /** The same thing in another colour. */
  close: Piece[];
  /** How many pieces it goes with, out of how many it could. */
  goes: number;
  of: number;
  /** Wears a year that pieces like it get. Undefined until there are six weeks of wears to go by. */
  rate?: number;
  /** What a wear of pieces in this category usually costs. */
  usual?: number;
  kind: 'twin' | 'many' | 'gap' | 'some' | 'new';
}

/** Weighs up something before it is bought, using only what is already in the wardrobe. */
export function weighUp(w: Wanted, d: Data): Verdict {
  const own = d.pieces.filter((p) => p.id !== w.id), slot = slotOf(w), what = garment(w.name);
  const peers = own.filter((p) => p.category === w.category || (slot && slotOf(p) === slot));
  // Without a telling name, only the category and colour are left to go by.
  const alike = peers.filter((p) => { const g = garment(p.name); return what === undefined || g === undefined ? p.category === w.category && !!w.colour && p.colour === w.colour : g === what; });
  const twins = alike.filter((p) => w.colour && p.colour && kin(p.colour) === kin(w.colour));
  const close = alike.filter((p) => !twins.includes(p));

  const suits = slot ? own.filter((p) => { const s = slotOf(p); return s && partners[slot].includes(s); }) : [];
  const goes = suits.filter((p) => calm(p.colour) || calm(w.colour) || kin(p.colour!) === kin(w.colour!)).length;

  const now = today(), logged = d.entries.filter((e) => e.kind === 'worn');
  const span = logged.length ? Math.min(365, daysBetween(logged[0].day, now)) : 0, since = addDays(now, -365);
  const pool = alike.length ? alike : peers.filter((p) => p.category === w.category);
  let rate: number | undefined;
  if (span >= 42 && pool.length) {
    const ids = new Set(pool.map((p) => p.id));
    rate = Math.round((logged.reduce((n, e) => n + (e.day > since ? e.pieceIds.filter((id) => ids.has(id)).length : 0), 0) / pool.length / span) * 365);
  }
  const costs = peers.filter((p) => p.category === w.category && p.price && d.wears.get(p.id)?.count).map((p) => p.price! / d.wears.get(p.id)!.count).sort((a, b) => a - b);
  return {
    twins, close, goes, of: suits.length, rate, usual: costs.length > 1 ? costs[Math.floor(costs.length / 2)] : undefined,
    kind: !own.length ? 'new' : twins.length ? 'twin' : close.length > 2 ? 'many' : close.length ? 'some' : 'gap',
  };
}

/** Looks it could be part of, made from clothes already owned. */
export function looksWith(w: Piece, d: Data, count = 3): Piece[][] {
  if (!slotOf(w)) return [];
  const all: Data = { ...d, home: d.home.map((p) => ({ ...p, status: 'clean' as const })) }, out: Piece[][] = [];
  let s = [...w.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  // The same looks come up each time the page is opened.
  const random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < count; i++) {
    const used = new Set(out.flat().filter((p) => p.id !== w.id).map((p) => p.id));
    const fresh = { ...all, home: all.home.filter((p) => !used.has(p.id)) };
    const look = mix(fresh, { keep: [w], random });
    if (look.length < 3 || !look.some((p) => p.id === w.id)) break;
    out.push(look);
  }
  return out.map((l) => l.map((p) => (p.id === w.id ? w : d.piece.get(p.id)!)));
}

/** A web address someone typed or pasted. Undefined when it isn't one. */
export function readLink(text: string): string | undefined {
  const t = text.trim();
  if (!t) return undefined;
  try { const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : undefined; } catch { return undefined; }
}
