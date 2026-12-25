import { expect, test } from 'vitest';
import { addDays, today } from '../data/days';
import { dare } from '../data/challenge';
import { defaults, newPiece } from '../data/rules';
import { shape, type Data } from '../data/shape';
import type { Entry, Feel, Outfit, Piece } from '../data/types';
import { every } from './capsule';
import { bestDry, dryDays } from './dry';
import { feelText, fits, leanText, madeFor, taste, toAsk } from './feel';
import type { Forecast } from './forecast';
import { looksIn, missing } from './missing';
import { mix } from './mix';
import { planWeek, todayLook } from './suggest';
import { spans, yearIn } from './year';

const D = today(), long = Date.now() - 400 * 864e5;
const piece = (name: string, category: string, more: Partial<Piece> = {}): Piece => ({ ...newPiece({ name, category }), createdAt: long, ...more });
const wore = (ago: number, pieces: Piece[], feel?: Feel, more: Partial<Entry> = {}): Entry => ({ id: crypto.randomUUID(), createdAt: 0, updatedAt: 0, day: addDays(D, -ago), kind: 'worn', pieceIds: pieces.map((p) => p.id), feel, ...more });
const outfit = (name: string, pieces: Piece[]): Outfit => ({ id: name, createdAt: 0, updatedAt: 0, name, tags: [], pieceIds: pieces.map((p) => p.id), favourite: false, draft: false });
const data = (pieces: Piece[], entries: Entry[] = [], outfits: Outfit[] = []): Data => shape({ pieces, outfits, entries: [...entries].sort((a, b) => a.day.localeCompare(b.day)), loads: [], trips: [], settings: defaults }, D);

const tee = piece('Tee', 'Tops', { colour: 'White' }), knit = piece('Wool Knit', 'Tops', { colour: 'Oat' }), jeans = piece('Jeans', 'Bottoms', { colour: 'Indigo' }), wool = piece('Wool Trousers', 'Bottoms', { colour: 'Grey' });
const coat = piece('Wool Coat', 'Outerwear', { colour: 'Navy' }), jacket = piece('Denim Jacket', 'Outerwear', { colour: 'Blue' }), shoes = piece('Sneakers', 'Shoes', { colour: 'White' }), linen = piece('Linen Dress', 'Dresses', { colour: 'Blue' });

test('looks are made for the weather their pieces are', () => {
  expect(madeFor([tee, jeans, shoes])).toBe(16);
  expect(madeFor([knit, wool, coat, shoes])).toBe(-2);
  expect(madeFor([linen])).toBe(26);
  expect(madeFor([shoes])).toBeUndefined();
});

test('feeling cold in the right clothes says something about the person, in the wrong ones it doesn’t', () => {
  const cold = (temp: number, what: Piece[], n = 3) => data([tee, knit, jeans, wool, coat, shoes, linen], Array.from({ length: n }, (_, i) => wore(i + 1, what, { warmth: 'cold', temp })));
  expect(taste(cold(16, [tee, jeans, shoes])).lean).toBe(-4);
  expect(taste(cold(16, [tee, jeans, shoes], 1)).lean).toBe(-2);
  expect(taste(cold(4, [linen, shoes])).lean).toBe(0);
  expect(taste(cold(16, [tee, jeans, shoes], 40)).lean).toBe(-6);
  const even = data([tee, jeans, shoes], [wore(1, [tee, jeans], { warmth: 'warm', temp: 16 }), wore(2, [tee, jeans], { warmth: 'cold', temp: 16 }), wore(3, [tee, jeans], { warmth: 'right', temp: 16 })]);
  expect(taste(even).lean).toBe(0);
  expect(leanText(taste(even))).toMatch(/much as/);
  expect(leanText(taste(cold(16, [tee, jeans, shoes])))).toBe('You feel the cold a little sooner, so looks are chosen as if it were 4° cooler.');
  // Without the weather or an answer there is nothing to learn, and nothing to say.
  const none = taste(data([tee, jeans], [wore(1, [tee, jeans], { warmth: 'cold' }), wore(2, [tee, jeans], {}), wore(3, [tee, jeans])]));
  expect([none.lean, none.answers, leanText(none)]).toEqual([0, 0, undefined]);
});

test('someone who feels the cold is dressed for a colder day', () => {
  const all = [tee, jeans, shoes, jacket], often = (feel: Feel) => data(all, Array.from({ length: 6 }, (_, i) => wore(i + 20, [tee, jeans, shoes], feel)));
  const layered = (d: Data) => { let n = 0; for (let i = 0; i < 20; i++) if (mix(d, { temp: 20 }).includes(jacket)) n++; return n; };
  expect(layered(often({ warmth: 'cold', temp: 16 }))).toBe(20);
  expect(layered(often({ warmth: 'right', temp: 16 }))).toBe(0);
});

test('a look that was wrong for a day like this isn’t suggested again for one', () => {
  const a = [tee, jeans, shoes], b = [knit, jeans, shoes], outfits = [outfit('Light', a), outfit('Snug', b)];
  const pick = (feel: Feel, temp?: number) => todayLook(data([tee, knit, jeans, shoes], [wore(40, a, feel), wore(30, b)], outfits), temp)?.outfit?.name;
  expect(pick({ warmth: 'right', temp: 16 }, 16)).toBe('Light');
  expect(pick({ warmth: 'cold', temp: 16 }, 15)).toBe('Snug');
  expect(pick({ warmth: 'cold', temp: 5 }, 16)).toBe('Light');
  expect(pick({ love: 'no' })).toBe('Snug');
  // Disliked is still better than nothing to wear.
  expect(todayLook(data([tee, jeans, shoes], [wore(1, a, { love: 'no' })], [outfits[0]]))?.outfit?.name).toBe('Light');
  const t = taste(data([tee, jeans, shoes], [wore(1, a, { love: 'yes' }), wore(2, a, { love: 'yes' }), wore(3, [tee, jeans], { love: 'no' })]));
  expect(fits(t, a)).toBe(18);
  expect(t.piece.get(tee.id)).toMatchObject({ yes: 2, no: 1, n: 3 });
  expect(t.piece.get(shoes.id)!.score).toBeGreaterThan(t.piece.get(tee.id)!.score);
});

test('the question is asked once, about a look, when the day is over', () => {
  const y = addDays(D, -1), ask = (e: Entry[], hour = 9) => toAsk(data([tee, jeans], e), D, y, hour)?.day;
  expect(ask([wore(1, [tee, jeans])])).toBe(y);
  expect(ask([wore(0, [tee, jeans])])).toBeUndefined();
  expect(ask([wore(0, [tee, jeans])], 18)).toBe(D);
  expect(ask([wore(1, [tee, jeans], {})])).toBeUndefined();
  expect(ask([wore(1, [tee])])).toBeUndefined();
  expect(ask([wore(2, [tee, jeans])])).toBeUndefined();
  expect([feelText({ warmth: 'cold', love: 'yes' }), feelText({ love: 'no' }), feelText({})]).toEqual(['Too cold, loved it', 'Not for me', '']);
});

test('what needs mending stays out of suggestions and plans', () => {
  const torn = { ...tee, mend: { what: 'Loose button', on: D } }, o = [outfit('Torn', [torn, jeans, shoes]), outfit('Whole', [knit, jeans, shoes])], d = data([torn, knit, jeans, shoes], [], o);
  for (let i = 0; i < 10; i++) expect(mix(d)).not.toContain(torn);
  expect(todayLook(d)?.outfit?.name).toBe('Whole');
  expect(planWeek(d, [D, addDays(D, 1)]).map((x) => x.outfit?.name)).toEqual(['Whole', undefined]);
  expect([dare(d, D)?.piece.name, dare(data([torn, jeans]), D)?.piece.name]).not.toContain('Tee');
  // Still there for someone who chooses it.
  expect(mix(d, { keep: [torn] })).toContain(torn);
});

test('good drying days are dry, not only free of rain', () => {
  const f = (list: Partial<Forecast['days'][string]>[]): Forecast => ({ at: 0, temp: 15, code: 1, days: Object.fromEntries(list.map((x, i) => [addDays(D, i), { min: 8, max: 18, code: 1, rain: 5, dry: 3, wind: 10, ...x }])) });
  const days = dryDays(f([{ rain: 80, code: 61 }, { dry: 0.6, code: 45 }, { dry: 1.8 }, { wind: 25 }, { rain: 35 }, { max: 1, dry: 1.2 }]), D);
  expect(days.map((x) => [x.good, x.why])).toEqual([[0, 'Rain likely'], [0, 'Damp and still'], [1, 'Slow, but fine'], [2, 'Dry and breezy'], [1, 'Could rain'], [0, 'Too cold']]);
  expect(bestDry(days)?.day).toBe(addDays(D, 3));
  expect(bestDry(dryDays(f([{ rain: 90 }, { dry: 1.4 }]), D))?.day).toBe(addDays(D, 1));
  expect(bestDry(dryDays(f([{ rain: 90 }]), D))).toBeUndefined();
  // A forecast from before the app asked how drying the air is.
  expect(dryDays(f([{ dry: undefined, max: 24, code: 0 }, { dry: undefined, max: 10, code: 3 }]), D).map((x) => x.good)).toEqual([2, 0]);
});

test('looks are counted the same way as they are made', () => {
  const names = [['Red Top', 'Tops', 'Red'], ['Linen Top', 'Tops', 'White'], ['Wool Skirt', 'Bottoms', 'Green'], ['Red Skirt', 'Bottoms', 'Red'], ['Sandals', 'Shoes', 'Yellow'], ['Boots', 'Shoes', 'Black'], ['Winter Boots', 'Shoes', 'Red'], ['Green Coat', 'Outerwear', 'Green'], ['Slip Dress', 'Dresses', 'Purple'], ['Winter Dress', 'Dresses', 'Black']];
  const all = [tee, knit, jeans, wool, coat, jacket, shoes, linen, ...names.map(([n, c, colour]) => piece(n, c, { colour }))];
  for (let i = 0; i <= all.length; i++) expect(looksIn(all.slice(0, i))).toBe([...every(all.slice(0, i))].length);
  for (let i = 0; i < all.length; i++) { const some = all.filter((_, j) => (j * 7 + i) % 3); expect(looksIn(some)).toBe([...every(some)].length); }
});

test('the missing piece is the one that makes the most of what’s there', () => {
  const tops = ['One', 'Two', 'Three', 'Four'].map((n, i) => piece(`${n} Tee`, 'Tops', { colour: ['White', 'Black', 'Navy', 'Grey'][i] })), d = data([...tops, jeans, shoes]);
  const m = missing(d);
  expect(m.now).toBe(4);
  expect(m.gaps.map((g) => g.more)).toEqual([4, 4, 4]);
  expect(new Set(m.gaps.map((g) => g.piece.category)).size).toBe(3);
  expect(m.gaps.every((g) => g.looks.length && g.looks.every((l) => l.includes(g.piece)))).toBe(true);
  // Nothing they already have, and nothing they turned down.
  expect(missing(data([...tops, jeans, shoes, piece('Black Trousers', 'Bottoms', { colour: 'Black' })])).gaps.map((g) => g.piece.name)).not.toContain('Black Trousers');
  const first = m.gaps[0].piece.name;
  expect(missing(d, [first]).gaps.map((g) => g.piece.name)).not.toContain(first);
  expect(missing(data([])).gaps).toEqual([]);
  expect(missing(data([])).now).toBe(0);
});

test('a piece that goes with little is found, with what would help it', () => {
  const plain = Array.from({ length: 5 }, (_, i) => piece(`Plain Tee ${i}`, 'Tops', { colour: 'White' })), loud = ['Red', 'Green', 'Blue'].map((c) => piece(`${c} Skirt`, 'Bottoms', { colour: c }));
  const d = data([...plain, piece('Purple Blouse', 'Tops', { colour: 'Purple' }), ...loud, shoes]), m = missing(d);
  expect(m.alone.map((x) => [x.piece.name, x.looks])).toEqual([['Purple Blouse', 0]]);
  expect(m.alone[0].then).toBeGreaterThan(0);
  expect(m.alone[0].help?.category).toBe('Bottoms');
});

test('a big wardrobe is weighed up quickly, and needs nothing', () => {
  const kinds: [string, string][] = [['Tee', 'Tops'], ['Jeans', 'Bottoms'], ['Sneakers', 'Shoes'], ['Jacket', 'Outerwear']], shades = ['Black', 'White', 'Red', 'Navy', 'Green', 'Sand', 'Pink'];
  const d = data(Array.from({ length: 600 }, (_, i) => piece(`${kinds[i % 4][0]} ${i}`, kinds[i % 4][1], { colour: shades[i % 7] }))), t = performance.now(), m = missing(d);
  expect(m.enough).toBe(true);
  expect(performance.now() - t).toBeLessThan(1500);
});

test('a year is drawn in the colours that were worn', () => {
  const y = yearIn(data([tee, jeans, linen, jacket, piece('Mystery', 'Tops')], [wore(3, [jeans, tee]), wore(2, [linen, jacket]), wore(1, [tee], undefined, { kind: 'planned' })]), addDays(D, -4), D);
  expect(y.days.map((x) => x.colours)).toEqual([[], ['White', 'Indigo'], ['Blue'], [], []]);
  expect([y.dressed, y.top.map((t) => t.name), y.bright?.days]).toEqual([2, ['Blue', 'Indigo', 'White'], 1]);
  const s = spans(data([tee], [wore(0, [tee]), wore(370, [tee])]), '2026-12-25');
  expect(s[0]).toEqual({ key: '12', label: '12 months', start: '2026-01-01', end: '2026-12-25' });
  expect(spans(data([]), '2026-03-31')).toEqual([{ key: '12', label: '12 months', start: '2025-04-01', end: '2026-03-31' }]);
});
