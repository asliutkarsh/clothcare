import { McpServer, type CallToolResult } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { addDays, daysBetween, today, weekOf } from '../../../src/data/days';
import { labelOf, labelText, sortWash } from '../../../src/data/care';
import { progress } from '../../../src/data/challenge';
import { cared, dueWash, newLoad, newPiece, packed, sameLook, stamp, toOutfit, toTrip, washed, washEvery, type Look } from '../../../src/data/rules';
import { lookPieces } from '../../../src/data/shape';
import { costPerWear, health, lookCost, spentIn } from '../../../src/data/stats';
import type { Care, Day, Entry, Outfit, Piece, Trip } from '../../../src/data/types';
import { colours } from '../../../src/lib/colours';
import { forecast } from '../../../src/lib/forecast';
import { awayText } from '../../../src/lib/format';
import { feelText } from '../../../src/lib/feel';
import { lookKey, mix } from '../../../src/lib/mix';
import { todayLook } from '../../../src/lib/suggest';
import { readLink, weighUp } from '../../../src/lib/wish';
import type { Edit, Wardrobe } from './wardrobe';

const instructions = `ClothCare is this person's own wardrobe: the clothes they own, their saved looks, what they wore or plan to wear, laundry, trips and a wishlist.
Start with get_overview. It gives today's date where they live, which every date here goes by.
Pieces and looks can be given by id or by exact name. Prefer ids when two have the same name.
Dirty pieces and pieces that are away can't be worn, so check before you suggest them. When a wash or a return would solve it, say so.
Only log, plan or change what they asked for. Deleting is done in the app.`;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.').refine((d) => addDays(d, 0) === d, 'There is no such day.').describe('YYYY-MM-DD');
const ref = z.string().min(1).max(100);
const colour = z.enum(Object.keys(colours) as [string, ...string[]]);
const text = (max: number) => z.string().trim().min(1).max(max);
const price = z.number().min(0).max(10_000_000);
const status = z.enum(['clean', 'needs_pressing', 'dirty']);
const care: Record<z.infer<typeof status>, Care> = { clean: 'clean', needs_pressing: 'press', dirty: 'dirty' };
const lookIn = { look: ref.optional().describe('A saved look, by id or name'), pieces: z.array(ref).min(1).max(12).optional().describe('Or the pieces themselves, by id or name') };

const say = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });
const round = (n: number | undefined) => (n === undefined ? undefined : Math.round(n * 100) / 100);

/** One row by its id, or by its name when only one has it. */
function find<T extends { id: string; name: string }>(what: string, rows: T[], given: string): T {
  const wanted = given.trim().toLowerCase();
  const byId = rows.find((r) => r.id === wanted);
  if (byId) return byId;
  const same = rows.filter((r) => r.name.toLowerCase() === wanted);
  if (same.length === 1) return same[0];
  const near = same.length ? same : rows.filter((r) => r.name.toLowerCase().includes(wanted));
  if (near.length === 1) return near[0];
  throw new Error(near.length ? `More than one ${what} matches "${given}": ${near.slice(0, 8).map((r) => `${r.name} (${r.id})`).join(', ')}. Use an id.` : `There is no ${what} called "${given}".`);
}

/** The tools an assistant gets. `open` reads the caller's wardrobe afresh. */
export function wardrobeServer(version: string, open: () => Promise<Wardrobe>): McpServer {
  const server = new McpServer({ name: 'clothcare', title: 'ClothCare', version, websiteUrl: 'https://clothcare.pages.dev' }, { instructions });
  const reads = { readOnlyHint: true, openWorldHint: false };
  const adds = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
  const sets = { ...adds, idempotentHint: true };

  const about = (p: Piece, w: Wardrobe) => {
    const n = w.d.wears.get(p.id), label = labelOf(p);
    return {
      id: p.id, name: p.name, category: p.category, colour: p.colour, status: p.status === 'press' ? 'needs_pressing' : p.status, away: p.away && awayText(p.away), due_back: p.away?.back, to_mend: p.mend?.what,
      worn_since_wash: w.d.unwashed.get(p.id), washed_after_wears: washEvery(p, w.d.settings) || undefined, care_label: label && labelText(label),
      favourite: p.favourite || undefined, tags: p.tags.length ? p.tags : undefined, price: p.price, worn: n?.count ?? 0, last_worn: n?.last, cost_per_wear: round(costPerWear(p.price, n?.count ?? 0)),
      wishlist: p.wish && (p.wish.passed ? `decided against on ${p.wish.passed}` : `wanted since ${p.wish.on}`), let_go: p.gone && `${p.gone.how} on ${p.gone.on}`,
    };
  };
  const names = (ids: string[], w: Wardrobe) => lookPieces(ids, w.d).map((p) => p.name);
  const planned = (e: Entry, w: Wardrobe) => ({ entry_id: e.id, day: e.day, kind: e.kind, look: e.outfitId && w.d.outfit.get(e.outfitId)?.name, pieces: names(e.pieceIds, w), felt: (e.feel && feelText(e.feel)) || undefined });
  const trouble = (pieces: Piece[]) => pieces.flatMap((p) => (p.away ? [`${p.name}: ${awayText(p.away)}`] : p.status === 'dirty' ? [`${p.name} needs a wash`] : p.mend ? [`${p.name} needs mending: ${p.mend.what}`] : p.status === 'press' ? [`${p.name} needs pressing`] : []));
  const owned = (w: Wardrobe, given: string[]) => [...new Map(given.map((g) => { const p = find('piece', w.d.pieces, g); return [p.id, p]; })).values()];
  const chosen = (w: Wardrobe, x: { look?: string; pieces?: string[] }): Look => {
    if (!x.look === !x.pieces) throw new Error('Give either a saved look or a list of pieces.');
    if (x.pieces) return { pieceIds: owned(w, x.pieces).map((p) => p.id) };
    const o = find('look', w.d.outfits.filter((l) => !l.draft), x.look!);
    return { outfitId: o.id, pieceIds: o.pieceIds };
  };
  /** The weather on a day where they live, if it's known. */
  const sky = async (w: Wardrobe, on: Day) => {
    if (!w.d.settings.place) return undefined;
    const f = await forecast(w.d.settings.place).catch(() => undefined), d = f?.days[on];
    return d && { low: d.min, high: d.max, chance_of_rain: d.rain, feels: Math.round((d.min + d.max * 2) / 3) };
  };

  // ---- Looking

  server.registerTool('get_overview', { title: 'Overview', description: 'Today at a glance: the date where they live, what is planned, the weather, laundry, what is away, the next trip, and how many pieces there are of each kind. Call this first.', annotations: { ...reads, openWorldHint: true } }, async () => {
    const w = await open(), { d } = w, now = w.here(today), weather = await sky(w, now);
    const look = w.here(() => todayLook(d, weather?.feels)), h = health(d.pieces, d.wears, now), trip = d.trips.find((t) => t.end >= now), s = d.settings;
    const wants = d.wishes.filter((p) => !p.wish!.passed), month = now.slice(0, 7);
    const washing = sortWash(d.home.filter((p) => p.status === 'dirty')), game = s.challenge && progress(s.challenge, d, now);
    return say({
      today: now, weekday: new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${now}T12:00Z`)), time_zone: s.zone ?? 'not known, so dates go by UTC', name: s.name || undefined, currency: s.currency, lives_in: s.place?.name, weather,
      todays_look: look && { kind: look.kind, look: look.outfit?.name, pieces: look.pieces.map((p) => p.name), to_sort_out: look.kind === 'worn' ? undefined : trouble(look.pieces) },
      this_week: weekOf(now, s.weekStartsMonday).flatMap((x) => (d.byDay.get(x) ?? []).map((e) => planned(e, w))),
      pieces: { owned: d.pieces.length, by_category: Object.fromEntries([...new Set([...s.categories, ...d.pieces.map((p) => p.category)])].map((c) => [c, d.pieces.filter((p) => p.category === c).length])), to_wash: d.home.filter((p) => p.status === 'dirty').map((p) => p.name), to_press: d.home.filter((p) => p.status === 'press').map((p) => p.name) },
      wash_loads: washing.length > 1 ? washing.map((l) => ({ load: l.title, degrees: l.temp, pieces: l.pieces.map((p) => p.name), without_a_label: l.unsure || undefined })) : undefined,
      challenge: game && { what: { ten: 'Dress from only these ten pieces, ten days', fresh: 'Seven days without repeating a top, bottoms or dress', forgotten: 'Wear each of these forgotten pieces once' }[s.challenge!.kind], done: game.got, of: game.target, ends: game.end, pieces: s.challenge!.pieceIds.length ? names(s.challenge!.pieceIds, w) : undefined },
      away: d.pieces.filter((p) => p.away).map((p) => ({ name: p.name, where: awayText(p.away!), due_back: p.away!.back })),
      saved_looks: d.outfits.filter((o) => !o.draft).length, not_worn_this_past_year: h.unworn.length, wishlist: wants.length,
      next_trip: trip && { id: trip.id, name: trip.name || trip.city, start: trip.start, end: trip.end }, spent_this_month: round(spentIn(month, d.piece.values())), monthly_budget: s.budget,
      note: d.piece.size ? undefined : 'This account is empty. The wardrobe may still be on their device: they can sign in there under Settings.',
    });
  });

  server.registerTool('search_wardrobe', {
    title: 'Search the wardrobe', description: 'Lists pieces, with how often each was worn, when last, and what it costs per wear. Without filters it lists everything they own.', annotations: reads,
    inputSchema: z.object({
      text: z.string().max(100).optional().describe('Words in the name, tags, fabric, size or notes'), category: z.string().max(60).optional(), colour: colour.optional(), status: status.optional(),
      where: z.enum(['owned', 'at_home', 'away', 'wishlist', 'let_go']).default('owned'), not_worn_for_days: z.number().int().min(1).optional().describe('Only pieces not worn in this many days'),
      sort: z.enum(['name', 'most_worn', 'least_worn', 'last_worn', 'price', 'cost_per_wear', 'newest']).default('name'), limit: z.number().int().min(1).max(200).default(60), offset: z.number().int().min(0).default(0),
    }),
  }, async (q) => {
    const w = await open(), { d } = w, words = (q.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const from = { owned: d.pieces, at_home: d.home, away: d.pieces.filter((p) => p.away), wishlist: d.wishes, let_go: [...d.piece.values()].filter((p) => p.gone) }[q.where];
    const since = q.not_worn_for_days && addDays(w.here(today), -q.not_worn_for_days), worn = (p: Piece) => d.wears.get(p.id)?.count ?? 0, last = (p: Piece) => d.wears.get(p.id)?.last ?? '';
    const by: Record<typeof q.sort, (a: Piece, b: Piece) => number> = { name: (a, b) => a.name.localeCompare(b.name), most_worn: (a, b) => worn(b) - worn(a), least_worn: (a, b) => worn(a) - worn(b), last_worn: (a, b) => last(b).localeCompare(last(a)), price: (a, b) => (b.price ?? -1) - (a.price ?? -1), cost_per_wear: (a, b) => (costPerWear(b.price, worn(b)) ?? -1) - (costPerWear(a.price, worn(a)) ?? -1), newest: (a, b) => b.createdAt - a.createdAt };
    const found = from.filter((p) => (!q.category || p.category.toLowerCase() === q.category.toLowerCase()) && (!q.colour || p.colour === q.colour) && (!q.status || p.status === care[q.status]) && (!since || last(p) < since)
      && words.every((t) => [p.name, p.category, p.colour, p.fabric, p.size, p.careNotes, ...p.tags].join(' ').toLowerCase().includes(t))).sort(by[q.sort]);
    return say({ found: found.length, pieces: found.slice(q.offset, q.offset + q.limit).map((p) => about(p, w)), more: found.length > q.offset + q.limit || undefined, categories: found.length ? undefined : d.settings.categories });
  });

  server.registerTool('get_piece', { title: 'Look at a piece', description: 'Everything about one piece, with its photo if it has one: details, care, the looks it is in, and when it was worn.', annotations: reads, inputSchema: z.object({ piece: ref.describe('Id or name'), photo: z.boolean().default(true).describe('Include the photo') }) }, async (q) => {
    const w = await open(), { d } = w, p = find('piece', [...d.piece.values()], q.piece), entries = d.entries.filter((e) => e.pieceIds.includes(p.id));
    const photo = q.photo && p.photoIds[0] ? await w.photo(p.photoIds[0]) : undefined;
    const out = say({
      ...about(p, w), size: p.size, fabric: p.fabric, care_notes: p.careNotes, bought_on: p.boughtOn, needs_pressing_after_wash: p.needsPress, link: p.wish?.link, photos: p.photoIds.length,
      looks: d.outfits.filter((o) => !o.draft && o.pieceIds.includes(p.id)).map((o) => ({ id: o.id, name: o.name })), planned_on: entries.filter((e) => e.kind === 'planned' && e.day >= w.here(today)).map((e) => e.day), last_worn_on: entries.filter((e) => e.kind === 'worn').slice(-10).map((e) => e.day).reverse(),
    });
    if (photo) out.content.push({ type: 'image', ...photo });
    return out;
  });

  server.registerTool('list_looks', { title: 'Saved looks', description: 'The looks they have saved, with their pieces and whether each could be worn right now.', annotations: reads, inputSchema: z.object({ text: z.string().max(100).optional().describe('Words in the name, occasion or tags'), only_ready: z.boolean().default(false).describe('Only looks whose pieces are all clean and at home') }) }, async (q) => {
    const w = await open(), { d } = w, words = (q.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const list = d.outfits.filter((o) => !o.draft && words.every((t) => [o.name, o.occasion, ...o.tags].join(' ').toLowerCase().includes(t))).map((o) => ({ o, ps: lookPieces(o.pieceIds, d) })).filter(({ ps }) => !q.only_ready || (ps.length && !trouble(ps).length));
    return say({ looks: list.map(({ o, ps }) => ({ id: o.id, name: o.name, occasion: o.occasion, tags: o.tags.length ? o.tags : undefined, favourite: o.favourite || undefined, pieces: ps.map((p) => p.name), worn: d.looks.get(o.id)?.count ?? 0, last_worn: d.looks.get(o.id)?.last, cost_per_wear: round(lookCost(ps, d.wears)), to_sort_out: trouble(ps).length ? trouble(ps) : undefined })) });
  });

  server.registerTool('get_calendar', { title: 'Calendar', description: 'What was worn and what is planned between two days, both included. Up to a year at a time.', annotations: reads, inputSchema: z.object({ from: day, to: day }) }, async (q) => {
    if (q.to < q.from || daysBetween(q.from, q.to) > 366) throw new Error('Give a range of up to a year, with the earlier day first.');
    const w = await open();
    return say({ entries: w.d.entries.filter((e) => e.day >= q.from && e.day <= q.to).map((e) => planned(e, w)) });
  });

  server.registerTool('list_trips', { title: 'Trips', description: 'Their trips, with the packing list and what is planned to wear on each day.', annotations: reads, inputSchema: z.object({ past: z.boolean().default(false).describe('Include trips that are over') }) }, async (q) => {
    const w = await open(), now = w.here(today);
    return say({ trips: w.d.trips.filter((t) => q.past || t.end >= now).map((t) => ({ id: t.id, name: t.name || t.city, city: t.city, start: t.start, end: t.end, days: t.days.filter((x) => x.title || x.note), wearing: w.d.entries.filter((e) => e.day >= t.start && e.day <= t.end).map((e) => planned(e, w)), packing: t.packing.map((p) => ({ item: p.label, packed: p.packed })) })) });
  });

  server.registerTool('get_insights', { title: 'Insights', description: 'How the wardrobe is used over a period: the most and least worn pieces, the best and worst value, colours, and what was spent.', annotations: reads, inputSchema: z.object({ days: z.number().int().min(7).max(3650).default(365).describe('How many days back to look') }) }, async (q) => {
    const w = await open(), { d } = w, now = w.here(today), since = addDays(now, -q.days), worn = new Map<string, number>(), logs = d.entries.filter((e) => e.kind === 'worn' && e.day > since);
    for (const e of logs) for (const id of e.pieceIds) worn.set(id, (worn.get(id) ?? 0) + 1);
    const n = (p: Piece) => worn.get(p.id) ?? 0, ranked = [...d.pieces].sort((a, b) => n(b) - n(a)), line = (p: Piece) => ({ name: p.name, worn: n(p) });
    const value = d.pieces.filter((p) => p.price).map((p) => ({ name: p.name, price: p.price, worn: d.wears.get(p.id)?.count ?? 0, cost_per_wear: round(costPerWear(p.price, d.wears.get(p.id)?.count ?? 0))! })).sort((a, b) => a.cost_per_wear - b.cost_per_wear);
    const bought = [...d.piece.values()].filter((p) => !p.wish && p.boughtOn && p.boughtOn > since), hues = new Map<string, number>();
    for (const p of d.pieces) if (p.colour) hues.set(p.colour, (hues.get(p.colour) ?? 0) + 1);
    return say({
      from: addDays(since, 1), to: now, currency: d.settings.currency, days_logged: new Set(logs.map((e) => e.day)).size, pieces_worn: worn.size, of: d.pieces.length, most_worn: ranked.filter(n).slice(0, 10).map(line), not_worn: ranked.filter((p) => !n(p)).map((p) => p.name).slice(0, 60),
      best_value: value.filter((v) => v.worn).slice(0, 5), worst_value: value.slice(-5).reverse(), colours: Object.fromEntries([...hues].sort((a, b) => b[1] - a[1])), bought: bought.length, spent: round(bought.reduce((s, p) => s + (p.price ?? 0), 0)), wardrobe_worth: round(d.pieces.reduce((s, p) => s + (p.price ?? 0), 0)),
    });
  });

  server.registerTool('suggest_looks', {
    title: 'Suggest looks', description: 'Puts together looks from what is clean and at home, going by the weather, what goes together and what has not been worn for a while. Nothing is saved.', annotations: { ...reads, openWorldHint: true },
    inputSchema: z.object({ day: day.optional().describe('The day it is for, YYYY-MM-DD. Today if left out'), count: z.number().int().min(1).max(5).default(3), include: z.array(ref).max(4).optional().describe('Pieces that have to be in it, by id or name'), temperature: z.number().min(-50).max(60).optional().describe('In °C. Looked up for their town if left out'), rain: z.boolean().optional() }),
  }, async (q) => {
    const w = await open(), { d } = w, weather = q.temperature === undefined || q.rain === undefined ? await sky(w, q.day ?? w.here(today)) : undefined;
    const keep = owned(w, q.include ?? []), temp = q.temperature ?? weather?.feels, rain = q.rain ?? (weather ? weather.chance_of_rain >= 50 : undefined), seen: string[] = [], looks: Piece[][] = [];
    for (let i = 0; i < q.count; i++) {
      const look = w.here(() => mix(d, { temp, rain, keep, seen }));
      if (!look.length || seen.includes(lookKey(look))) break;
      seen.push(lookKey(look)); looks.push(look);
    }
    return say({ weather, looks: looks.map((l) => ({ pieces: l.map((p) => ({ id: p.id, name: p.name, colour: p.colour })), to_sort_out: trouble(l).length ? trouble(l) : undefined })), note: looks.length ? undefined : 'There isn’t enough clean to make a look. It takes a top and bottoms, or a dress.' });
  });

  server.registerTool('check_before_buying', { title: 'Check before buying', description: 'Weighs up something they are thinking of buying against what they own: what is like it, how much it goes with, how often things like it get worn, and their budget. Nothing is saved.', annotations: reads, inputSchema: z.object({ name: text(80).describe('What it is, like "Camel Wool Coat". The kind of garment comes last'), category: text(60).describe('One of their categories, from get_overview'), colour: colour.optional(), price: price.optional() }) }, async (q) => {
    const w = await open(), { d } = w, v = w.here(() => weighUp({ id: 'new', ...q }, d)), s = d.settings, spent = spentIn(w.here(today).slice(0, 7), d.piece.values());
    const list = (ps: Piece[]) => ps.map((p) => ({ name: p.name, colour: p.colour, worn: d.wears.get(p.id)?.count ?? 0, last_worn: d.wears.get(p.id)?.last }));
    return say({
      same_thing_and_colour: list(v.twins), same_thing_other_colours: list(v.close), goes_with: `${v.goes} of ${v.of} pieces`, wears_a_year_for_things_like_it: v.rate ?? 'not enough logged yet to tell', cost_per_wear_in_the_first_year: q.price && v.rate ? round(q.price / v.rate) : undefined, usual_cost_per_wear_in_category: round(v.usual),
      currency: s.currency, budget: s.budget ? { monthly: s.budget, spent_this_month: round(spent), left_after_buying: round(s.budget - spent - (q.price ?? 0)) } : undefined,
    });
  });

  // ---- Changing

  server.registerTool('plan_look', { title: 'Plan a look', description: 'Puts a look on a day in their calendar. A day can hold more than one.', annotations: sets, inputSchema: z.object({ day, ...lookIn }) }, async (q) => {
    const w = await open(), look = chosen(w, q);
    if (q.day < w.here(today)) throw new Error('That day has passed. Use log_wear for what was worn.');
    const there = w.d.byDay.get(q.day)?.find((e) => sameLook(e, look));
    if (there) return say({ already_there: planned(there, w) });
    const entry: Entry = { ...stamp(), day: q.day, kind: 'planned', ...look };
    await w.write([{ kind: 'entries', id: entry.id, make: () => entry }]);
    return say({ planned: planned(entry, w), to_sort_out: trouble(lookPieces(look.pieceIds, w.d)) });
  });

  server.registerTool('cancel_plan', { title: 'Cancel a plan', description: 'Takes a planned look off the calendar. What was already worn has to be taken back in the app.', annotations: { ...sets, destructiveHint: true }, inputSchema: z.object({ entry_id: z.uuid().describe('From get_calendar or get_overview') }) }, async (q) => {
    const w = await open(), e = w.d.entries.find((x) => x.id === q.entry_id);
    if (!e) throw new Error('There is no such plan. It may have been removed already.');
    if (e.kind !== 'planned') throw new Error('This was already worn. It can be taken back in the app, under Calendar.');
    await w.write([{ kind: 'entries', id: e.id, make: (now) => { if (now?.kind === 'worn') throw new Error('This was just logged as worn.'); return null; } }]);
    return say({ cancelled: planned(e, w) });
  });

  server.registerTool('log_wear', { title: 'Log what was worn', description: 'Notes that they wore something. It counts towards cost per wear, and pieces that have had enough wears go on the wash pile. Logging the same look twice in a day counts once.', annotations: sets, inputSchema: z.object({ day: day.optional().describe('YYYY-MM-DD. Today if left out'), ...lookIn }) }, async (q) => {
    const w = await open(), { d } = w, now = w.here(today), on = q.day ?? now, look = chosen(w, q);
    if (on > now) throw new Error('That day hasn’t come yet. Use plan_look.');
    const match = d.byDay.get(on)?.find((e) => sameLook(e, look));
    if (match?.kind === 'worn') return say({ already_logged: planned(match, w) });
    const pieces = lookPieces(look.pieceIds, d), before = w.here(() => dueWash(pieces, on, d.settings, (p) => d.unwashed.get(p.id) ?? 0)), wash = pieces.filter((p) => before[p.id]);
    const entry: Entry = { ...(match ?? stamp()), day: on, kind: 'worn', ...look, before, loggedAt: Math.max(Date.now(), ...pieces.map((p) => (p.washedAt ?? 0) + 1)) };
    await w.write([{ kind: 'entries', id: entry.id, make: () => entry }, ...wash.filter((p) => p.status !== 'dirty').map((p): Edit => ({ kind: 'pieces', id: p.id, make: (x) => ({ ...(x ?? p), status: 'dirty' }) }))]);
    return say({ logged: planned(entry, w), to_wash: wash.map((p) => p.name) });
  });

  server.registerTool('save_look', { title: 'Save a look', description: 'Saves a look they can wear again, from pieces they own.', annotations: adds, inputSchema: z.object({ name: text(80), pieces: z.array(ref).min(1).max(12).describe('By id or name'), occasion: text(40).optional().describe('Like Workday, Weekend or Evening'), tags: z.array(text(30)).max(10).optional() }) }, async (q) => {
    const w = await open(), pieces = owned(w, q.pieces), key = lookKey(pieces), same = w.d.outfits.find((o) => !o.draft && [...o.pieceIds].sort().join() === key);
    if (same) return say({ already_saved: { id: same.id, name: same.name } });
    const o: Outfit = toOutfit({ name: q.name, pieceIds: pieces.map((p) => p.id), occasion: q.occasion, tags: q.tags ?? [] });
    await w.write([{ kind: 'outfits', id: o.id, make: () => o }]);
    return say({ saved: { id: o.id, name: o.name, pieces: pieces.map((p) => p.name) } });
  });

  const details = { colour: colour.optional(), size: text(30).optional(), fabric: text(80).optional(), care_notes: text(300).optional(), care_label: z.object({ how: z.enum(['machine', 'hand', 'dry_clean']), max_temperature: z.number().int().min(20).max(95).optional().describe('In °C, for the machine'), gentle: z.boolean().optional() }).optional().describe('What the label sewn into it says. Sorts the wash into loads'), price: price.optional(), bought_on: day.optional(), tags: z.array(text(30)).max(12).optional(), favourite: z.boolean().optional(), needs_pressing_after_wash: z.boolean().optional(), wash_after_wears: z.number().int().min(0).max(100).optional().describe('How many wears it gets before it goes on the wash pile. 0 means only when they put it there. Without it, it follows its category') };
  type Details = z.infer<z.ZodObject<typeof details>>;
  const known = (x: object) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined));
  const patch = (q: Details) => known({ colour: q.colour, size: q.size, fabric: q.fabric, careNotes: q.care_notes, label: q.care_label && (q.care_label.how === 'machine' ? known({ how: 'machine', temp: q.care_label.max_temperature, gentle: q.care_label.gentle || undefined }) : { how: q.care_label.how === 'hand' ? 'hand' : 'dry' }), price: q.price, boughtOn: q.bought_on, tags: q.tags?.map((t) => t.replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-')), favourite: q.favourite, needsPress: q.needs_pressing_after_wash, washEvery: q.wash_after_wears });
  const category = (w: Wardrobe, given: string) => {
    const all = [...new Set([...w.d.settings.categories, ...w.d.pieces.map((p) => p.category)])], c = all.find((x) => x.toLowerCase() === given.trim().toLowerCase());
    if (!c) throw new Error(`There is no category "${given}". Theirs are: ${all.join(', ')}.`);
    return c;
  };

  server.registerTool('add_pieces', { title: 'Add clothes', description: 'Adds clothes they own, one or many. Photos can be added in the app afterwards.', annotations: adds, inputSchema: z.object({ pieces: z.array(z.object({ name: text(80), category: text(60).describe('One of their categories, from get_overview'), ...details })).min(1).max(100) }) }, async (q) => {
    const w = await open(), pieces = q.pieces.map((x) => newPiece({ name: x.name, category: category(w, x.category), ...patch(x) }));
    const had = pieces.filter((p) => w.d.pieces.some((o) => o.name.toLowerCase() === p.name.toLowerCase())).map((p) => p.name);
    await w.write(pieces.map((p) => ({ kind: 'pieces', id: p.id, make: () => p })));
    return say({ added: pieces.map((p) => ({ id: p.id, name: p.name })), note: had.length ? `They already had something called ${had.join(', ')}.` : undefined });
  });

  server.registerTool('update_piece', { title: 'Change a piece', description: 'Changes details of a piece, including whether it is clean. Anything left out stays as it is.', annotations: sets, inputSchema: z.object({ piece: ref.describe('Id or name'), name: text(80).optional(), category: text(60).optional(), status: status.optional(), ...details }) }, async (q) => {
    const w = await open(), p = find('piece', [...w.d.pieces, ...w.d.wishes], q.piece);
    const change = { ...patch(q), ...known({ name: q.name, category: q.category && category(w, q.category) }) }, status = q.status && care[q.status];
    if (!Object.keys(change).length && !status) throw new Error('Say what to change.');
    const next = (now: Piece): Piece => ({ ...now, ...change, ...(status && cared(now, status)) });
    await w.write([{ kind: 'pieces', id: p.id, make: (now) => { if (!now) throw new Error('This piece was just deleted.'); return next(now); } }]);
    return say({ changed: about(next(p), w) });
  });

  server.registerTool('set_whereabouts', { title: 'Lent, in repair or back', description: 'Notes that a piece is lent out, in repair or stored away, so it isn’t suggested, or that it is back home.', annotations: sets, inputSchema: z.object({ piece: ref.describe('Id or name'), now: z.enum(['home', 'lent', 'repair', 'stored']), who_or_where: text(80).optional().describe('Like Sam, the tailor or the attic'), back_on: day.optional() }) }, async (q) => {
    const w = await open(), p = find('piece', w.d.pieces, q.piece), away = q.now === 'home' ? undefined : { how: q.now, since: w.here(today), where: q.who_or_where, back: q.back_on };
    await w.write([{ kind: 'pieces', id: p.id, make: (now) => { if (!now) throw new Error('This piece was just deleted.'); return { ...now, away }; } }]);
    return say({ changed: about({ ...p, away }, w) });
  });

  server.registerTool('finish_wash', { title: 'Finish a wash', description: 'Marks pieces as washed and logs the load. Pieces that need pressing afterwards go to that pile.', annotations: adds, inputSchema: z.object({ pieces: z.array(ref).min(1).max(100).optional().describe('By id or name. Everything on the wash pile if left out') }) }, async (q) => {
    const w = await open(), pieces = q.pieces ? owned(w, q.pieces) : w.d.home.filter((p) => p.status === 'dirty');
    if (!pieces.length) throw new Error('Nothing is waiting for a wash.');
    const load = newLoad(pieces.map((p) => p.id));
    await w.write([{ kind: 'loads', id: load.id, make: () => load }, ...pieces.map((p): Edit => ({ kind: 'pieces', id: p.id, make: (now) => ({ ...(now ?? p), ...washed(now ?? p) }) }))]);
    return say({ washed: pieces.map((p) => p.name), to_press: pieces.filter((p) => p.needsPress).map((p) => p.name) });
  });

  server.registerTool('add_to_wishlist', { title: 'Add to the wishlist', description: 'Puts something they might buy on their wishlist.', annotations: adds, inputSchema: z.object({ name: text(80), category: text(60), colour: colour.optional(), price: price.optional(), link: z.string().max(500).optional() }) }, async (q) => {
    const w = await open(), link = q.link ? readLink(q.link) : undefined;
    if (q.link && !link) throw new Error('That link isn’t a web address.');
    const p = newPiece({ name: q.name, category: category(w, q.category), ...known({ colour: q.colour, price: q.price }), archived: true, wish: { on: w.here(today), link } });
    await w.write([{ kind: 'pieces', id: p.id, make: () => p }]);
    return say({ added: { id: p.id, name: p.name } });
  });

  server.registerTool('save_trip', { title: 'Plan a trip', description: 'Makes a trip, or changes one, and adds to its packing list. To plan what to wear on each day, use plan_look with those days.', annotations: adds, inputSchema: z.object({ trip: ref.optional().describe('Id or name of a trip to change. Leave out for a new one'), name: text(80).optional(), city: text(80).optional(), start: day.optional(), end: day.optional(), pack: z.array(ref).max(60).optional().describe('Pieces to pack, by id or name'), also_pack: z.array(text(80)).max(60).optional().describe('Other things, like a charger') }) }, async (q) => {
    const w = await open(), old = q.trip ? find('trip', w.d.trips.map((t) => ({ ...t, name: t.name || t.city })), q.trip) : undefined, clothes = owned(w, q.pack ?? []);
    if (!old && !(q.city && q.start && q.end)) throw new Error('A new trip needs a city, a start and an end.');
    const made = stamp();
    const make = (now?: Trip): Trip => {
      if (old && !now) throw new Error('This trip was just deleted.');
      const t = toTrip({ name: q.name ?? now?.name ?? '', city: q.city ?? now!.city, start: q.start ?? now!.start, end: q.end ?? now!.end, place: q.city && q.city !== now?.city ? undefined : now?.place }, now);
      const have = new Set(t.packing.map((x) => x.pieceId ?? x.label.toLowerCase()));
      return { ...t, ...(now ? {} : made), packing: [...t.packing, ...clothes.filter((p) => !have.has(p.id)).map(packed), ...[...new Set(q.also_pack ?? [])].filter((x) => !have.has(x.toLowerCase())).map((label) => ({ id: crypto.randomUUID(), label, packed: false }))] };
    };
    const id = old?.id ?? made.id, t = make(w.d.trips.find((x) => x.id === id));
    await w.write([{ kind: 'trips', id, make }]);
    return say({ saved: { id, name: t.name || t.city, city: t.city, start: t.start, end: t.end, packing: t.packing.map((x) => x.label) } });
  });

  return server;
}
