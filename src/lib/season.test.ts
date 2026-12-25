import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { addPiece, clearEverything, planLook, setBox } from '../data/actions';
import { addDays } from '../data/days';
import { db, saveSettings } from '../data/db';
import type { Forecast } from './forecast';
import { boxes, LOOSE, swap, swapDue, swapText, turning } from './season';
import { readData } from './store';

const D = '2026-10-10';
beforeEach(async () => { vi.useFakeTimers({ now: new Date(`${D}T10:00:00`), toFake: ['Date'] }); await clearEverything(); });
afterEach(() => { vi.useRealTimers(); });
const sky = (max: number, from = D): Forecast => ({ at: 0, temp: max, code: 1, days: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [addDays(from, i), { min: max - 6, max, code: 1, rain: 0 }])) });
const here = { name: 'Here', lat: 52, lon: 5 }, down = { name: 'There', lat: -34, lon: 151 };

test('which way the weather goes', () => {
  expect(turning(D, here)).toBe('cold');
  expect(turning(D, down)).toBe('warm');
  expect(turning('2026-04-10', here)).toBe('warm');
  expect(turning(D, here, sky(27))).toBe('warm');
  expect(turning('2026-04-10', here, sky(8, '2026-04-10'))).toBe('cold');
  expect(turning(D, here, sky(17))).toBe('cold');
});

test('lists what goes in and out, and remembers the box', async () => {
  const linen = await addPiece({ name: 'Linen shirt', category: 'Tops' }), shorts = await addPiece({ name: 'Shorts', category: 'Bottoms' }), tee = await addPiece({ name: 'Tee', category: 'Tops' });
  const knit = await addPiece({ name: 'Wool jumper', category: 'Tops' }), parka = await addPiece({ name: 'Parka', category: 'Outerwear' });
  const undo = await setBox([knit, parka], ' Blue box ');
  let d = await readData();
  expect(d.piece.get(knit)?.away).toEqual({ how: 'stored', since: D, where: 'Blue box' });
  expect(d.home.some((p) => p.id === knit)).toBe(false);
  let s = swap(d, 'cold', D);
  expect(s.out.map((p) => p.id).sort()).toEqual([knit, parka].sort());
  expect(s.pack.map((p) => p.id).sort()).toEqual([linen, shorts].sort());
  expect(swapText(s)).toBe('2 pieces to bring out, 2 to pack away');
  expect(swap(d, 'warm', D)).toMatchObject({ out: [], pack: [] });
  // Something planned for next week stays out.
  await planLook(addDays(D, 6), { pieceIds: [linen, tee] });
  s = swap(await readData(), 'cold', D);
  expect([s.pack.map((p) => p.id), s.soon.map((p) => p.id)]).toEqual([[shorts], [linen]]);
  await undo();
  expect((await db.pieces.get(knit))?.away).toBeUndefined();
  await setBox([knit], ''); await setBox([parka], 'Attic'); await setBox([tee], 'attic');
  d = await readData();
  expect(boxes(d).map((b) => [b.name === LOOSE ? b.name : b.name.toLowerCase(), b.pieces.length])).toEqual([['attic', 2], [LOOSE, 1]]);
  await setBox([parka]);
  expect((await db.pieces.get(parka))?.away).toBeUndefined();
});

test('it’s brought up once a season', async () => {
  const ids: string[] = [];
  for (const n of ['Wool jumper', 'Parka', 'Fleece']) ids.push(await addPiece({ name: n, category: 'Tops' }));
  expect(swapDue(await readData(), undefined, D)).toBeUndefined();
  await setBox(ids, 'Attic');
  await saveSettings({ place: here });
  expect(swapDue(await readData(), undefined, D)?.to).toBe('cold');
  await saveSettings({ swapped: { to: 'cold', on: D } });
  expect(swapDue(await readData(), undefined, addDays(D, 60))).toBeUndefined();
  await saveSettings({ swapped: { to: 'warm', on: addDays(D, -20) } });
  expect(swapDue(await readData(), undefined, D)).toBeUndefined();
  await saveSettings({ swapped: { to: 'warm', on: addDays(D, -170) } });
  expect(swapDue(await readData(), undefined, D)?.to).toBe('cold');
  await saveSettings({ swapped: { to: 'cold', on: addDays(D, -360) } });
  expect(swapDue(await readData(), undefined, D)?.to).toBe('cold');
});
