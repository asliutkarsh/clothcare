import { expect, test } from 'vitest';
import { labelOf, labelText, readLabel, shadeOf, sortWash } from '../data/care';
import { dare, forgotten, onThisDay, progress } from '../data/challenge';
import { addDays, today } from '../data/days';
import { defaults, newPiece } from '../data/rules';
import { shape, type Data } from '../data/shape';
import type { Entry, Piece } from '../data/types';
import { capsule, countLooks, every } from './capsule';
import { listing } from './listing';
import { mix, slotOf } from './mix';
import { CLOSE, match, nameOf, toneAt, tones } from './tone';

const D = today(), long = Date.now() - 400 * 864e5;
const piece = (name: string, category: string, more: Partial<Piece> = {}): Piece => ({ ...newPiece({ name, category }), createdAt: long, ...more });
const wore = (day: string, pieces: Piece[], more: Partial<Entry> = {}): Entry => ({ id: crypto.randomUUID(), createdAt: 0, updatedAt: 0, day, kind: 'worn', pieceIds: pieces.map((p) => p.id), ...more });
const data = (pieces: Piece[], entries: Entry[] = []): Data => shape({ pieces, outfits: [], entries: [...entries].sort((a, b) => a.day.localeCompare(b.day)), loads: [], trips: [], settings: defaults }, D);

test('care notes are read the way people write them', () => {
  const read = (s: string) => { const l = readLabel(s); return l && labelText(l); };
  expect(read('30° inside out, rarely')).toBe('30°');
  expect(read('30° gentle, hang dry')).toBe('30°, gentle');
  expect(read('Machine wash 40C')).toBe('40°');
  expect(read('Hand wash cold')).toBe('By hand');
  expect(read('Dry clean once a season')).toBe('Dry clean');
  expect(read('30 degrees, do not dry clean')).toBe('30°');
  expect(read('Do not dry clean')).toBeUndefined();
  expect(read('Wool cycle, press with a cloth')).toBe('30°, gentle');
  expect(read('Wipe clean')).toBeUndefined();
  expect(read('Bought for 40 pounds')).toBeUndefined();
  expect(read('')).toBeUndefined();
  expect(labelOf({ careNotes: '30°', label: { how: 'dry' } })).toEqual({ how: 'dry' });
});

test('the wash is split by label and shade, at the coolest any piece takes', () => {
  const white = piece('Shirt', 'Tops', { colour: 'White', careNotes: '60°' }), cream = piece('Tee', 'Tops', { colour: 'Cream', careNotes: '40°' }), black = piece('Jeans', 'Bottoms', { colour: 'Black', careNotes: '40°' }), plain = piece('Socks', 'Accessories', { colour: 'Navy' });
  const red = piece('Dress', 'Dresses', { colour: 'Red', careNotes: '30° delicate' }), knit = piece('Knit', 'Tops', { careNotes: 'Hand wash' }), coat = piece('Coat', 'Outerwear', { careNotes: 'Dry clean' }), shoes = piece('Runners', 'Shoes', { colour: 'White' }), belt = piece('Woven Belt', 'Accessories', { colour: 'Brown' });
  const loads = sortWash([white, cream, black, plain, red, knit, coat, shoes, belt]);
  expect(loads.map((l) => [l.title, l.temp, l.unsure, l.pieces.map((p) => p.name).join()])).toEqual([
    ['Lights', 40, 0, 'Shirt,Tee'], ['Darks', 30, 1, 'Jeans,Socks'], ['Gentle colours', 30, 0, 'Dress'], ['By hand', undefined, 0, 'Knit'], ['Wipe clean', undefined, 0, 'Runners,Woven Belt'], ['For the dry cleaner', undefined, 0, 'Coat'],
  ]);
  expect(sortWash([])).toEqual([]);
  expect([shadeOf('Black'), shadeOf('White'), shadeOf('Red'), shadeOf()]).toEqual(['darks', 'lights', 'colours', 'colours']);
});

test('ten by ten counts days dressed from the ten, and forgives a day off', () => {
  const ten = Array.from({ length: 10 }, (_, i) => piece(`T${i}`, i < 5 ? 'Tops' : 'Bottoms')), other = piece('Other', 'Tops'), scarf = piece('Scarf', 'Accessories');
  const start = addDays(D, -4), c = { kind: 'ten' as const, start, pieceIds: ten.map((p) => p.id) };
  const d = data([...ten, other, scarf], [wore(addDays(start, -1), [ten[0]]), wore(start, [ten[0], ten[5], scarf]), wore(addDays(start, 1), [other, ten[5]]), wore(addDays(start, 3), [ten[1], ten[6]])]);
  const p = progress(c, d, D);
  expect([p.got, p.target, p.won, p.over, p.left]).toEqual([2, 10, false, false, 10]);
  expect(p.marks.slice(0, 6).map((m) => m.state)).toEqual(['done', 'off', 'none', 'done', 'none', 'ahead']);
  expect(p.marks[1].because).toEqual([other]);
  expect(progress(c, d, addDays(start, 14))).toMatchObject({ over: true, left: 0 });
  const all = data(ten, Array.from({ length: 11 }, (_, i) => wore(addDays(start, i), [ten[i % 5], ten[5 + (i % 5)]])));
  expect(progress(c, all, addDays(start, 10))).toMatchObject({ got: 10, won: true, over: false });
});

test('a fresh week lets shoes and coats come back, not clothes', () => {
  const a = piece('A', 'Tops'), b = piece('B', 'Tops'), jeans = piece('Jeans', 'Bottoms'), skirt = piece('Skirt', 'Bottoms'), boots = piece('Boots', 'Shoes'), coat = piece('Coat', 'Outerwear');
  const p = progress({ kind: 'fresh', start: D, pieceIds: [] }, data([a, b, jeans, skirt, boots, coat], [wore(D, [a, jeans, boots, coat]), wore(addDays(D, 1), [b, skirt, boots, coat]), wore(addDays(D, 2), [a, skirt, boots])]), addDays(D, 2));
  expect(p.marks.slice(0, 3).map((m) => m.state)).toEqual(['done', 'done', 'off']);
  expect(p.marks[2].because.map((x) => x.name)).toEqual(['A', 'Skirt']);
});

test('forgotten five counts each piece once', () => {
  const five = Array.from({ length: 5 }, (_, i) => piece(`F${i}`, 'Tops')), c = { kind: 'forgotten' as const, start: addDays(D, -3), pieceIds: five.map((p) => p.id) };
  const d = data(five, [wore(addDays(D, -10), [five[4]]), wore(addDays(D, -3), [five[0], five[1]]), wore(addDays(D, -2), [five[0]]), wore(D, [five[2]])]);
  const p = progress(c, d, D);
  expect([p.got, p.won, [...p.worn].length]).toEqual([3, false, 3]);
  expect(p.marks.slice(0, 4).map((m) => m.state)).toEqual(['done', 'off', 'none', 'done']);
  // Letting a piece go mid-way, or starting with fewer, still leaves something that can be finished.
  expect(progress({ ...c, pieceIds: c.pieceIds.slice(0, 2) }, d, D)).toMatchObject({ got: 2, target: 2, won: true });
});

test('the daily dare stays the same all day, also after it is worn', () => {
  const old = Array.from({ length: 6 }, (_, i) => piece(`Old ${i}`, 'Tops', { createdAt: long + i })), recent = piece('Recent', 'Tops'), dirty = piece('Dirty', 'Tops', { status: 'dirty', createdAt: long - 5 }), fresh = piece('New', 'Tops', { createdAt: Date.now() });
  const entries = [wore(addDays(D, -2), [recent])], d = data([...old, recent, dirty, fresh], entries), first = dare(d, D)!;
  expect(forgotten(d, D).map((x) => x.piece.name)).toEqual(['Dirty', ...old.map((p) => p.name)]);
  expect(old).toContain(first.piece);
  expect(first.done).toBe(false);
  const after = dare(data([...old.map((p) => (p === first.piece ? { ...p, status: 'dirty' as const } : p)), recent, dirty, fresh], [...entries, wore(D, [first.piece])]), D)!;
  expect([after.piece.id, after.done]).toEqual([first.piece.id, true]);
  expect(new Set(Array.from({ length: 6 }, (_, i) => dare(d, addDays(D, i))!.piece.id)).size).toBeGreaterThan(3);
  expect(dare(data([recent], entries), D)).toBeUndefined();
});

test('on this day goes back whole years first, then to photos from a month or half a year ago', () => {
  const a = piece('A', 'Tops'), now = '2026-12-25';
  expect(onThisDay(data([a], [wore('2024-12-25', [a]), wore('2025-12-25', [a])]), now)).toMatchObject({ ago: 'A year ago today', entry: { day: '2025-12-25' } });
  expect(onThisDay(data([a], [wore('2024-12-25', [a], { photo: 'p' }), wore('2025-12-25', [a])]), now)).toMatchObject({ ago: '2 years ago today' });
  expect(onThisDay(data([a], [wore('2026-11-25', [a])]), now)).toBeUndefined();
  expect(onThisDay(data([a], [wore('2026-11-25', [a], { photo: 'p' })]), now)).toMatchObject({ ago: 'A month ago today' });
  expect(onThisDay(data([a], [wore('2026-03-01', [a], { photo: 'p' })]), '2026-03-31')).toBeUndefined();
  expect(onThisDay(data([a], [wore('2026-12-25', [a], { kind: 'planned' })]), '2027-12-25')).toBeUndefined();
});

test('a capsule makes the most of a few pieces, and keeps what was asked for', () => {
  const colours = ['White', 'Navy', 'Red', 'Green', 'Black', 'Grey'];
  const all = [...Array.from({ length: 12 }, (_, i) => piece(`Top ${i}`, 'Tops', { colour: colours[i % 6] })), ...Array.from({ length: 8 }, (_, i) => piece(`Bottom ${i}`, 'Bottoms', { colour: colours[(i + 1) % 6] })), ...Array.from({ length: 4 }, (_, i) => piece(`Shoe ${i}`, 'Shoes', { colour: 'Black' })), ...Array.from({ length: 4 }, (_, i) => piece(`Coat ${i}`, 'Outerwear', { colour: 'Navy' })), piece('Dress', 'Dresses', { colour: 'Pink' })];
  const d = data(all), c = capsule(d, { size: 10 }), dress = all.at(-1)!;
  expect(c.pieces).toHaveLength(10);
  expect(c.count).toBe(54);
  expect(c.looks).toHaveLength(9);
  expect(new Set(c.looks.flat().map((p) => p.id)).size).toBe(10);
  expect(capsule(d, { size: 8, keep: [dress.id], not: [c.pieces[0].id] }).pieces).toContain(dress);
  expect(capsule(d, { size: 8, not: [c.pieces[0].id] }).pieces).not.toContain(c.pieces[0]);
  expect(capsule(data([]), { size: 10 })).toEqual({ pieces: [], count: 0, looks: [] });
  expect(capsule(data(all.slice(0, 3)), { size: 10 })).toMatchObject({ count: 0 });
  // A red top and green bottoms don't count as a look. A dress alone does.
  expect(countLooks([all[2], piece('B', 'Bottoms', { colour: 'Green' })])).toBe(0);
  expect(countLooks([dress])).toBe(1);
  // The quick count and the looks themselves have to agree.
  let s = 7;
  const rnd = (n: number) => (s = (s * 48271) % 2147483647) % n;
  for (let i = 0; i < 200; i++) {
    const some = Array.from({ length: rnd(14) }, (_, k) => piece(`${['Wool', 'Linen', 'Plain'][rnd(3)]} ${k}`, ['Tops', 'Bottoms', 'Dresses', 'Shoes', 'Outerwear', 'Accessories'][rnd(6)], { colour: [...colours, undefined][rnd(7)] }));
    expect(countLooks(some)).toBe([...every(some)].length);
  }
});

test('a big wardrobe doesn’t make the capsule slow', () => {
  const cats = ['Tops', 'Bottoms', 'Dresses', 'Shoes', 'Outerwear'], all = Array.from({ length: 600 }, (_, i) => piece(`P${i}`, cats[i % 5], { colour: ['White', 'Navy', 'Red', 'Green'][i % 4] })), t = performance.now();
  expect(capsule(data(all), { size: 18 }).pieces).toHaveLength(18);
  expect(performance.now() - t).toBeLessThan(1000);
});

test('a listing says what is known and nothing about its condition', () => {
  const p = piece('Straight Jeans', 'Bottoms', { colour: 'Indigo', size: '28', price: 95, fabric: 'Rigid denim', careNotes: '30° inside out', boughtOn: addDays(D, -300) });
  const l = listing(p, data([p], [wore(addDays(D, -1), [p]), wore(addDays(D, -2), [p])]));
  expect(l.title).toBe('Indigo Straight Jeans, size 28');
  expect(l.text).toContain('Care: 30°');
  expect(l.text).toContain('Worn: 2 times');
  expect(l.text).not.toMatch(/condition|undefined|perfect/i);
  expect(l.price).toBeGreaterThan(20); expect(l.price).toBeLessThan(60);
  const bare = piece('Navy Tee', 'Tops', { colour: 'Navy' });
  expect(listing(bare, data([bare]))).toMatchObject({ title: 'Navy Tee', price: undefined });
});

const image = (w: number, h: number, at: (x: number, y: number) => number[]) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...at(x, y), 255], (y * w + x) * 4); return { data, width: w, height: h } as ImageData; };
test('a picture is boiled down to the colours people would name', () => {
  // Dusk: navy sky, a band of orange, a small red sun, dark ground.
  const dusk = image(100, 100, (x, y) => (y > 80 ? [24, 24, 26] : Math.hypot(x - 50, y - 60) < 10 ? [190, 40, 44] : y > 50 ? [226, 108, 44] : [38, 52, 92]));
  const t = tones(dusk);
  expect(t.map((x) => x.name).sort()).toEqual(['Black', 'Navy', 'Orange', 'Red']);
  expect(t.slice(0, 2).map((x) => x.name).sort()).toEqual(['Navy', 'Orange']);
  expect(toneAt(dusk, 50, 60)).toMatchObject({ name: 'Red', hex: '#be282c' });
  expect(toneAt(dusk, 0, 0).name).toBe('Navy');
  expect(nameOf(255, 255, 255)).toBe('White');
  expect([match('Navy', 'Navy'), match(undefined, 'Navy'), match('Multi', 'Navy')]).toEqual([1, 0, 0.3]);
  expect(match('Indigo', 'Navy')).toBeGreaterThan(CLOSE);
  expect(match('Red', 'Navy')).toBeLessThan(0.2);
  // Tan leans towards a sunset without being called orange.
  expect(match('Cognac', 'Orange')).toBeGreaterThan(0.3); expect(match('Cognac', 'Orange')).toBeLessThan(CLOSE);
});

test('a look can be steered towards colours', () => {
  const all = ['Red', 'Blue', 'Green', 'Yellow', 'White'].flatMap((c) => [piece(`${c} tee`, 'Tops', { colour: c }), piece(`${c} trousers`, 'Bottoms', { colour: c }), piece(`${c} shoes`, 'Shoes', { colour: c })]);
  const look = mix(data(all), { skip: ['layer', 'extra'], prefer: (ps) => (ps.reduce((a, p) => a + Math.max(match(p.colour, 'Green'), match(p.colour, 'White')), 0) / ps.length) * 200 });
  expect(look.every((p) => ['Green', 'White'].includes(p.colour!))).toBe(true);
  expect(look.map(slotOf)).toEqual(['top', 'bottom', 'shoes']);
});
