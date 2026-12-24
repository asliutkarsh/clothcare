import 'fake-indexeddb/auto';
import { beforeEach, expect, test, vi } from 'vitest';
import { addPiece, addPieces, addWish, buyWish, clearEverything, letGo, logWear, passWish, planLook, saveOutfit, saveTrip, setAway, setCare } from '../data/actions';
import { exportBackup, readBackup, restoreBackup } from '../data/backup';
import { addDays } from '../data/days';
import { db } from '../data/db';
import { health } from '../data/stats';
import { fileName, nameAll } from '../screens/AddMany';
import { mix } from './mix';
import { nudges } from './reminder';
import { readData } from './store';
import { planWeek, todayLook } from './suggest';
import { nameColour } from './tone';
import { garment, looksWith, readLink, weighUp } from './wish';

const D = '2026-12-24', near = (n: number) => addDays(D, n);
beforeEach(async () => { vi.useFakeTimers({ now: new Date(`${D}T10:00:00`), toFake: ['Date'] }); await clearEverything(); });
const p = (name: string, category: string, colour?: string, price?: number) => addPiece({ name, category, colour, price });

/** One block of colour in the middle of a plain background, lit unevenly like a real photo. */
function photo(piece: number[], back: number[], second?: number[]) {
  const w = 120, h = 150, px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const on = x > 28 && x < 92 && y > 24 && y < 126, c = on ? (second && (x >> 3) % 2 ? second : piece) : back, light = 0.9 + 0.1 * (x / w) + (on ? 0.05 * Math.sin(x / 4) : 0);
    px.set([c[0] * light, c[1] * light, c[2] * light, 255], (y * w + x) * 4);
  }
  return nameColour(px, w, h);
}
const wall = [232, 228, 220], desk = [150, 118, 84];
test.each([
  ['Black', [32, 33, 30]], ['Navy', [34, 46, 84]], ['Red', [178, 48, 42]], ['Green', [66, 118, 84]], ['Pink', [216, 150, 164]], ['Yellow', [224, 190, 74]], ['Purple', [124, 92, 150]], ['Grey', [150, 151, 146]],
])('reads %s from a photo', (name, rgb) => { expect(photo(rgb, wall)).toBe(name); });
test('a white piece on a dark table is white, not table', () => { expect(['White', 'Cream']).toContain(photo([244, 242, 236], desk)); });
test('a photo of nothing in particular gets no colour', () => {
  let s = 1;
  const w = 90, h = 90, px = new Uint8ClampedArray(w * h * 4);
  // Patches of every colour, right up to the edges.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { s = ((x >> 4) * 7 + (y >> 4) * 13) % 11; px.set([(s * 61) % 256, (s * 131) % 256, (s * 197) % 256, 255], (y * w + x) * 4); }
  expect([undefined, 'Multi']).toContain(nameColour(px, w, h));
});

test('a file name is used only when it says what the piece is', () => {
  expect(fileName('blue-linen-shirt.jpg')).toBe('Blue linen shirt');
  expect(fileName('IMG_2041.HEIC')).toBe('');
  expect(fileName('Screenshot 2026-12-01 at 10.22.png')).toBe('');
  expect(fileName('PXL_20261224_101112.jpg')).toBe('');
});
test('unnamed pieces get names of their own', () => {
  const x = (name: string, category: string, colour: string) => ({ name, category, colour });
  expect(nameAll([x('', 'Tops', 'Navy'), x('', 'Tops', 'Navy'), x('Gran’s coat', 'Outerwear', 'Red'), x('', 'Shoes', 'Multi'), x('', 'Gym', ''), x('', '', '')], ['navy top'])).toEqual(['Navy top 2', 'Navy top 3', 'Gran’s coat', 'Shoes', 'Gym', 'Piece']);
});

test('many pieces are saved together or not at all', async () => {
  const photos = [{ type: 'image/jpeg', data: new ArrayBuffer(8) }];
  await expect(addPieces([{ input: { name: 'Tee', category: 'Tops' }, photos }, { input: { name: '', category: 'Tops' }, photos }])).rejects.toThrow('needs a name');
  expect([await db.pieces.count(), await db.photos.count()]).toEqual([0, 0]);
  expect(await addPieces([{ input: { name: 'Tee', category: 'Tops' }, photos }, { input: { name: 'Knit', category: 'Tops' }, photos: [...photos, ...photos] }])).toHaveLength(2);
  expect([await db.pieces.count(), await db.photos.count()]).toEqual([2, 3]);
});

test('the last word in a name says what a piece is', () => {
  const same = (a: string, b: string) => expect(garment(a)).toBe(garment(b));
  same('Linen Shirt Dress', 'Black Slip Dress'); same('Denim Jacket', 'Quilted Field Jacket'); same('White Oxford Shirt', 'Silk Blouse'); same('Heavy White Tee', 'Navy T-shirt'); same('Two tees', 'A t shirt'); same('Dresses', 'Slip Dress'); same('Merino Roll Neck', 'Fisherman Knit');
  expect(garment('Straight Jeans')).not.toBe(garment('Wide-Leg Trousers'));
  expect(garment('Something nice')).toBeUndefined();
});

test('a wish stays out of the wardrobe until it is bought', async () => {
  const jeans = await p('Straight Jeans', 'Bottoms', 'Indigo', 95);
  const id = await addWish({ name: 'Linen Shirt', category: 'Tops', colour: 'White', price: 72 }, 'https://shop.example/shirt');
  let d = await readData();
  expect(d.pieces.map((x) => x.id)).toEqual([jeans]);
  expect(d.wishes.map((x) => x.id)).toEqual([id]);
  expect(health([...d.piece.values()], d.wears, D).percent).toBe(100);
  // Its place in a backup is checked like everything else.
  await restoreBackup(readBackup(JSON.stringify(await exportBackup())));
  expect((await db.pieces.get(id))?.wish).toEqual({ on: D, link: 'https://shop.example/shirt' });
  const undo = await buyWish(id);
  d = await readData();
  expect(d.piece.get(id)).toMatchObject({ archived: false, boughtOn: D, status: 'clean' });
  expect(d.piece.get(id)?.wish).toBeUndefined();
  expect(d.wishes).toHaveLength(0);
  await undo();
  expect((await readData()).wishes).toHaveLength(1);
  await passWish(id, true);
  expect((await db.pieces.get(id))?.wish?.passed).toBe(D);
  await passWish(id, false);
  expect((await db.pieces.get(id))?.wish?.passed).toBeUndefined();
  await expect(buyWish(jeans)).rejects.toThrow('no longer on your wishlist');
});

test('weighing something up looks at what it repeats, what it goes with and what it would cost', async () => {
  const wish = { id: 'w', name: 'White Linen Shirt', category: 'Tops', colour: 'White', price: 72 };
  expect(weighUp(wish, await readData())).toMatchObject({ kind: 'new', twins: [], close: [], goes: 0, of: 0 });
  const oxford = await p('Oxford Shirt', 'Tops', 'Cream', 60), silk = await p('Silk Blouse', 'Tops', 'Navy', 110);
  await p('Heavy Tee', 'Tops', 'White', 30);
  const jeans = await p('Straight Jeans', 'Bottoms', 'Indigo', 95); await p('Red Trousers', 'Bottoms', 'Red', 80); await p('Boots', 'Shoes', 'Black', 190);
  let v = weighUp(wish, await readData());
  expect([v.kind, v.twins.map((x) => x.id), v.close.map((x) => x.id), v.goes, v.of]).toEqual(['twin', [oxford], [silk], 3, 3]);
  // Too few wears to say anything about habits yet.
  await logWear(near(-10), { pieceIds: [oxford, jeans] });
  expect(weighUp(wish, await readData()).rate).toBeUndefined();
  for (const n of [-73, -60, -50, -40, -30]) await logWear(near(n), { pieceIds: [oxford] });
  for (const n of [-70, -20]) await logWear(near(n), { pieceIds: [silk] });
  v = weighUp(wish, await readData());
  // Eight wears over two pieces in 73 days.
  expect(v.rate).toBe(20);
  expect(v.usual).toBeCloseTo(55);
  expect(weighUp({ ...wish, colour: 'Green' }, await readData()).kind).toBe('some');
  expect(weighUp({ ...wish, name: 'Rain Jacket', category: 'Outerwear' }, await readData()).kind).toBe('gap');
  // Two loud colours don't go together.
  expect(weighUp({ ...wish, colour: 'Green' }, await readData()).goes).toBe(2);
  const looks = looksWith({ ...(await db.pieces.get(oxford))!, id: 'w', name: 'Linen Shirt' }, await readData());
  expect(looks.length).toBeGreaterThan(0);
  expect(looks.every((l) => l.some((x) => x.id === 'w') && l.length >= 3)).toBe(true);
  const met = looks.flat().filter((x) => x.id !== 'w').map((x) => x.id);
  expect(new Set(met).size).toBe(met.length);
});
test('a category of one’s own still gets an answer', async () => {
  await p('Green one', 'Gym', 'Green'); await p('Blue one', 'Gym', 'Blue');
  const v = weighUp({ id: 'w', name: 'Another', category: 'Gym', colour: 'Green', price: 10 }, await readData());
  expect([v.kind, v.twins.length, v.of]).toEqual(['twin', 1, 0]);
});

test('links have to be web addresses', () => {
  expect(readLink('shop.example/coat')).toBe('https://shop.example/coat');
  expect(readLink(' http://shop.example ')).toBe('http://shop.example/');
  for (const bad of ['', 'javascript:alert(1)', 'data:text/html,x', 'coat', 'file:///etc/passwd', 'https://']) expect(readLink(bad)).toBeUndefined();
});

test('a piece that is away is left out until it is back', async () => {
  const tee = await p('Tee', 'Tops', 'White'), knit = await p('Knit', 'Tops', 'Oat'), jeans = await p('Jeans', 'Bottoms', 'Indigo'), boots = await p('Boots', 'Shoes', 'Black');
  const look = await saveOutfit({ name: 'Usual', pieceIds: [tee, jeans, boots] });
  expect(todayLook(await readData())?.outfit?.id).toBe(look);
  const undo = await setAway(tee, { how: 'lent', since: D, where: 'Sam', back: near(3) });
  let d = await readData();
  expect([d.pieces.length, d.home.length]).toEqual([4, 3]);
  expect(todayLook(d)).toBeUndefined();
  for (let i = 0; i < 20; i++) expect(mix(d).map((x) => x.id)).not.toContain(tee);
  // Planned again only from the day it is due.
  expect(planWeek(d, Array.from({ length: 5 }, (_, i) => near(i))).find((x) => x.outfit)?.day).toBe(near(3));
  await undo();
  d = await readData();
  expect(d.home).toHaveLength(4);
  expect(todayLook(d)?.outfit?.id).toBe(look);
  await setAway(knit, { how: 'stored', since: D });
  await letGo(knit, 'donated');
  expect((await db.pieces.get(knit))?.away).toBeUndefined();
  await setAway(jeans, { how: 'repair', since: D });
  await restoreBackup(readBackup(JSON.stringify(await exportBackup())));
  expect((await db.pieces.get(jeans))?.away).toEqual({ how: 'repair', since: D });
  const bad = await exportBackup();
  bad.pieces[0].away = { how: 'lost', since: D } as never;
  expect(() => readBackup(JSON.stringify(bad))).toThrow('damaged');
});

test('reminders talk about tomorrow in the evening and today in the morning', async () => {
  const shirt = await p('Oxford Shirt', 'Tops'), jeans = await p('Jeans', 'Bottoms');
  const look = await saveOutfit({ name: 'Clean Desk', pieceIds: [shirt, jeans] });
  await planLook(near(1), { outfitId: look }); await planLook(near(4), { outfitId: look });
  await setCare([shirt], 'press');
  await saveTrip({ name: '', city: 'Lisbon', start: near(6), end: near(8), packing: [{ id: 'a', label: 'Passport', packed: false }] });
  const evening = nudges(await readData(), '20:00');
  expect(evening).toHaveLength(14);
  expect(evening[0]).toMatchObject({ title: 'Tomorrow: Clean Desk', body: 'Oxford Shirt needs pressing first.', to: `/calendar?day=${near(1)}` });
  expect(evening[0].at.toString()).toContain('20:00:00');
  expect(evening[1].title).toBe('What are you wearing tomorrow?');
  // Too far off to know whether it will be clean.
  expect(evening[3]).toMatchObject({ title: 'Tomorrow: Clean Desk', body: 'Oxford Shirt, Jeans' });
  expect(evening[5]).toMatchObject({ title: 'Lisbon: tomorrow', body: '1 thing left to pack.' });
  expect(new Set(evening.map((n) => n.id)).size).toBe(14);
  // It is past eight already, so the first morning is tomorrow's.
  const morning = nudges(await readData(), '08:00');
  expect(morning).toHaveLength(13);
  expect(morning[0]).toMatchObject({ title: 'Today: Clean Desk', to: '/' });
  // Nothing to say on a day that's already logged.
  await logWear(D, { outfitId: look });
  expect(nudges(await readData(), '11:00')[0].at.getDate()).toBe(25);
});
