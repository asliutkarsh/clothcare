import { clearEverything } from '../data/actions';
import { db, getSettings, saveSettings, stamp } from '../data/db';
import { addDays, fromDay, today } from '../data/days';
import type { Away, Care, Entry, Feel, Load, Outfit, PackItem, Piece, Trip } from '../data/types';

type Seed = [key: string, name: string, category: string, colour: string, price: number, size: string, fabric: string, care: string, tags: string, status?: Care];
const pieces: Seed[] = [
  ['trench', 'The Everyday Trench', 'Outerwear', 'Sand', 248, 'S', '100% cotton gabardine', 'Spot clean, hang to air', 'workwear transitional rain'],
  ['coat', 'Long Wool Coat', 'Outerwear', 'Navy', 320, 'S', '80% wool, 20% cashmere', 'Dry clean once a season', 'winter workwear'],
  ['jacket', 'Quilted Field Jacket', 'Outerwear', 'Olive', 140, 'M', 'Recycled nylon', '30° gentle, hang dry', 'weekend rain'],
  ['blazer', 'Soft Blazer', 'Outerwear', 'Grey', 180, 'S', 'Wool blend', 'Dry clean', 'workwear evening'],
  ['oxford', 'White Oxford Shirt', 'Tops', 'White', 68, 'S', '100% cotton', '40°, iron while damp', 'workwear capsule', 'press'],
  ['stripe', 'Breton Tee', 'Tops', 'Navy', 45, 'S', 'Organic cotton', '30°, line dry', 'weekend capsule', 'dirty'],
  ['knit', 'Fisherman Knit', 'Tops', 'Oat', 135, 'M', '100% lambswool', 'Hand wash, dry flat', 'winter weekend'],
  ['tee', 'Heavy White Tee', 'Tops', 'White', 32, 'S', 'Organic cotton', '40°, line dry', 'capsule basics', 'dirty'],
  ['silk', 'Silk Blouse', 'Tops', 'Cream', 110, 'S', '100% silk', 'Hand wash cold', 'evening workwear'],
  ['roll', 'Merino Roll Neck', 'Tops', 'Black', 85, 'S', 'Extra-fine merino', 'Wool cycle, dry flat', 'winter workwear capsule'],
  ['jeans', 'Straight Jeans', 'Bottoms', 'Indigo', 95, '28', 'Rigid denim', '30° inside out, rarely', 'weekend capsule'],
  ['wide', 'Wide-Leg Trousers', 'Bottoms', 'Black', 120, '38', 'Wool blend', 'Wool cycle, press with a cloth', 'workwear evening', 'press'],
  ['chino', 'Pleated Chinos', 'Bottoms', 'Sand', 78, '28', 'Cotton twill', '40°, iron medium', 'workwear weekend', 'dirty'],
  ['skirt', 'Bias Midi Skirt', 'Bottoms', 'Burgundy', 88, 'S', 'Viscose satin', '30° gentle, hang dry', 'evening transitional'],
  ['slip', 'Black Slip Dress', 'Dresses', 'Black', 130, 'S', 'Viscose satin', '30° gentle, hang dry', 'evening occasion'],
  ['shirtdress', 'Linen Shirt Dress', 'Dresses', 'Blue', 105, 'S', '100% linen', '30°, iron while damp', 'summer travel'],
  ['loafers', 'Leather Loafers', 'Shoes', 'Cognac', 165, 'EU 39', 'Calf leather', 'Wipe, condition monthly', 'workwear capsule'],
  ['sneakers', 'White Sneakers', 'Shoes', 'White', 110, 'EU 39', 'Leather', 'Wipe clean', 'weekend travel capsule'],
  ['boots', 'Chelsea Boots', 'Shoes', 'Black', 190, 'EU 39', 'Calf leather', 'Waterproof before winter', 'winter rain'],
  ['tote', 'Canvas Tote', 'Accessories', 'Cream', 40, 'One size', 'Heavy canvas', '30°, dry flat', 'travel weekend'],
  ['bag', 'Structured Bag', 'Accessories', 'Cognac', 210, 'One size', 'Vegetable-tanned leather', 'Keep dry, stuff to store', 'workwear'],
  ['scarf', 'Checked Scarf', 'Accessories', 'Multi', 55, 'One size', 'Lambswool', 'Hand wash cold', 'winter'],
  ['belt', 'Woven Belt', 'Accessories', 'Brown', 38, 'S', 'Leather', 'Wipe clean', 'basics'],
];
const looks: [string, string, string, string, string[], boolean?][] = [
  ['frost', 'First Frost', 'Workday', 'winter workwear', ['coat', 'roll', 'wide', 'boots'], true],
  ['errands', 'Rainy Errands', 'Weekend', 'rain weekend', ['jacket', 'knit', 'jeans', 'boots']],
  ['gallery', 'Gallery Day', 'Weekend', 'transitional', ['trench', 'silk', 'jeans', 'loafers'], true],
  ['desk', 'Clean Desk', 'Workday', 'workwear', ['blazer', 'oxford', 'chino', 'loafers']],
  ['coffee', 'Slow Coffee', 'Everyday', 'weekend capsule', ['stripe', 'jeans', 'sneakers', 'tote']],
  ['late', 'Late Table', 'Evening', 'evening', ['slip', 'blazer', 'boots', 'bag']],
  ['harbour', 'Harbour Walk', 'Travel', 'travel', ['trench', 'tee', 'chino', 'sneakers']],
];
/** Days before today, and the look worn. Busier lately, as a real log tends to be. */
const worn: [number, string][] = [
  [1, 'coffee'], [2, 'desk'], [3, 'frost'], [5, 'gallery'], [6, 'errands'], [8, 'desk'], [9, 'harbour'], [11, 'frost'], [12, 'coffee'], [15, 'desk'], [16, 'late'], [18, 'errands'], [20, 'gallery'], [22, 'coffee'], [25, 'frost'], [27, 'harbour'],
  [30, 'desk'], [33, 'coffee'], [36, 'errands'], [39, 'gallery'], [43, 'desk'], [46, 'harbour'], [50, 'late'], [54, 'coffee'], [58, 'gallery'], [63, 'frost'], [68, 'coffee'], [74, 'desk'], [79, 'harbour'], [85, 'gallery'], [92, 'coffee'], [101, 'late'], [112, 'desk'], [126, 'harbour'], [140, 'gallery'], [158, 'coffee'], [176, 'desk'],
];

/** A made-up wardrobe to look around in. It is dated from today so every screen has something to show. */
export async function loadSample() {
  const now = today();
  const at = (daysAgo: number) => fromDay(addDays(now, -daysAgo)).getTime() + 9 * 3_600_000;
  const row = (daysAgo: number) => ({ ...stamp(), createdAt: at(daysAgo) });
  const pid = new Map<string, string>(), oid = new Map<string, string>();

  const ps: Piece[] = pieces.map(([key, name, category, colour, price, size, fabric, careNotes, tags, status = 'clean'], i) => {
    const r = row(200 - i);
    pid.set(key, r.id);
    return { ...r, name, category, colour, price, size, fabric, careNotes, tags: tags.split(' '), status, washedAt: at(13), ...(key === 'jeans' && { washEvery: 5 }), ...(key === 'knit' && { washEvery: 4 }), favourite: ['trench', 'jeans', 'loafers', 'knit'].includes(key), needsPress: ['oxford', 'wide', 'shirtdress'].includes(key), archived: false, boughtOn: addDays(now, -(260 + i * 37)), photoIds: [] };
  });
  const ids = (keys: string[]) => keys.map((k) => pid.get(k)!);
  const os: Outfit[] = looks.map(([key, name, occasion, tags, keys, favourite = false], i) => {
    const r = row(190 - i);
    oid.set(key, r.id);
    return { ...r, name, occasion, tags: tags.split(' '), pieceIds: ids(keys), favourite, draft: false };
  });
  const entry = (offset: number, look: string, kind: Entry['kind']): Entry => ({ ...row(Math.max(0, -offset)), ...(kind === 'worn' && { loggedAt: at(-offset) }), day: addDays(now, offset), kind, outfitId: oid.get(look), pieceIds: ids(looks.find(([k]) => k === look)![4]) });
  const es = [entry(-365, 'gallery', 'worn'), ...worn.map(([ago, look], i) => ({ ...entry(-ago, look, 'worn'), ...(ago > 1 && i % 3 !== 2 && { feel: { warmth: i % 9 === 4 ? 'cold' : 'right', love: i % 7 === 5 ? 'fine' : 'yes', temp: 15 } satisfies Feel }) })), entry(0, 'gallery', 'planned'), entry(2, 'errands', 'planned'), entry(12, 'harbour', 'planned'), entry(13, 'gallery', 'planned')];
  const ls: Load[] = ([[4, ['oxford', 'chino', 'tee', 'stripe']], [13, ['stripe', 'jeans', 'tee', 'chino', 'oxford']], [24, ['silk', 'roll']], [41, ['oxford', 'chino', 'tee', 'stripe']], [70, ['jeans', 'stripe', 'tee']], [110, ['oxford', 'chino', 'slip']]] as [number, string[]][])
    .map(([ago, keys]) => ({ ...row(ago), pieceIds: ids(keys), litres: keys.length * 12, finishedAt: at(ago) }));

  const pack = (keys: string[], extra: string[], done: number): PackItem[] => [
    ...keys.map((k) => { const p = pieces.find(([x]) => x === k)!; return { id: crypto.randomUUID(), label: p[1], detail: p[2], pieceId: pid.get(k)!, packed: false }; }),
    ...extra.map((label) => ({ id: crypto.randomUUID(), label, packed: false })),
  ].map((p, i) => ({ ...p, packed: i < done }));
  const trip = (from: number, nights: number, t: Pick<Trip, 'name' | 'city' | 'place' | 'packing'>, titles: string[]): Trip => ({ ...row(10), ...t, start: addDays(now, from), end: addDays(now, from + nights), days: Array.from({ length: nights + 1 }, (_, i) => ({ day: addDays(now, from + i), title: titles[i] })) });
  const ts = [
    trip(12, 3, { name: 'Long Weekend in Lisbon', city: 'Lisbon', place: { name: 'Lisbon', lat: 38.72, lon: -9.14 }, packing: pack(['trench', 'tee', 'chino', 'sneakers', 'silk', 'jeans', 'loafers', 'tote'], ['Passport or ID', 'Phone charger', 'Toiletries', 'Underwear × 4', 'Socks × 4'], 5) }, ['Arrive and wander', 'Tiles and trams', 'By the river', 'Home']),
    trip(-52, 3, { name: 'Autumn in Porto', city: 'Porto', place: { name: 'Porto', lat: 41.15, lon: -8.61 }, packing: pack(['trench', 'jeans', 'boots', 'slip', 'blazer'], ['Phone charger', 'Toiletries'], 7) }, []),
  ];

  // One piece that has already moved on, so its history has something in it.
  const sun = { ...row(199), name: 'Striped Sundress', category: 'Dresses', colour: 'Yellow', price: 75, size: 'S', fabric: 'Cotton poplin', tags: ['summer'], status: 'clean' as Care, favourite: false, needsPress: false, archived: true, photoIds: [], gone: { how: 'sold' as const, on: addDays(now, -34), got: 30, looks: [] } };
  ps.push(sun);
  for (const ago of [195, 188, 181, 172, 166, 161, 155, 149, 144]) es.push({ ...row(ago), day: addDays(now, -ago), kind: 'worn', pieceIds: [sun.id] });

  // Two things being thought about, and one that was decided against.
  const wish = (ago: number, name: string, category: string, colour: string, price: number, passed?: number): Piece => ({ ...row(ago), name, category, colour, price, tags: [], status: 'clean', favourite: false, needsPress: false, archived: true, photoIds: [], wish: { on: addDays(now, -ago), passed: passed === undefined ? undefined : addDays(now, -passed) } });
  ps.push(wish(19, 'Camel Wool Coat', 'Outerwear', 'Sand', 290), wish(6, 'Linen Shirt', 'Tops', 'White', 72), wish(40, 'Canvas Sneakers', 'Shoes', 'Cream', 85, 12));
  // And one at the tailor.
  Object.assign(ps.find((p) => p.name === 'Bias Midi Skirt')!, { away: { how: 'repair', since: addDays(now, -4), where: 'the tailor', back: addDays(now, 3) } satisfies Away });

  await db.transaction('rw', [db.pieces, db.outfits, db.entries, db.loads, db.trips, db.settings], async () => {
    // Only ever fills an empty wardrobe.
    if (await db.pieces.count()) return;
    await Promise.all([db.pieces.bulkAdd(ps), db.outfits.bulkAdd(os), db.entries.bulkAdd(es), db.loads.bulkAdd(ls), db.trips.bulkAdd(ts)]);
    await saveSettings({ sample: true });
  });
}

/** Removes the samples and keeps the person's own preferences. */
export async function clearSample() {
  const { name, place, currency, theme, weekStartsMonday, autoCare, weatherEdits, nudges, askFeel } = await getSettings();
  await clearEverything();
  await saveSettings({ name, place, currency, theme, weekStartsMonday, autoCare, weatherEdits, nudges, askFeel });
}
