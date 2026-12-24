import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { bringBack, letGo, logWear, packPieces, planLook, saveOutfit, saveTrip, setCare, updatePiece } from '../data/actions';
import { exportBackup, readBackup, restoreBackup } from '../data/backup';
import { addDays, daysBetween, today } from '../data/days';
import { db } from '../data/db';
import type { Piece } from '../data/types';
import { findSubject } from './cutout';
import { lookKey, mix, slotOf, swapOne } from './mix';
import { recap } from './recap';
import { loadSample } from './sample';
import { readData } from './store';
import { planWeek } from './suggest';

const now = today();
const byName = async (name: string) => (await db.pieces.toArray()).find((p) => p.name === name)!;
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const slots = (ps: Piece[]) => ps.map((p) => slotOf(p));

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); await loadSample(); });

test('slots come from the category, or the name when the category is unknown', () => {
  expect(slotOf({ category: 'Dresses', name: 'Black Slip' })).toBe('dress');
  expect(slotOf({ category: 'Upper half', name: 'White Oxford Shirt' })).toBe('top');
  expect(slotOf({ category: 'Office', name: 'Dress shirt' })).toBe('top');
  expect(slotOf({ category: 'Bits', name: 'Thing' })).toBeUndefined();
});

test('a shuffled look is complete, ready to wear and never doubles up', async () => {
  const d = await readData();
  for (let i = 0; i < 60; i++) {
    const look = mix(d, { random: seeded(i), temp: [2, 12, 26, undefined][i % 4] });
    const s = slots(look);
    expect(new Set(s).size).toBe(s.length);
    expect(s.includes('dress') !== (s.includes('top') && s.includes('bottom'))).toBe(true);
    expect(look.every((p) => p.status !== 'dirty' && !p.archived)).toBe(true);
  }
});

test('shuffle follows the weather', async () => {
  const d = await readData();
  const many = (temp: number) => Array.from({ length: 40 }, (_, i) => mix(d, { random: seeded(i), temp }));
  expect(many(3).every((l) => slots(l).includes('layer'))).toBe(true);
  expect(many(27).some((l) => slots(l).includes('layer'))).toBe(false);
  const knits = (ls: Piece[][]) => ls.flat().filter((p) => /Knit|Roll Neck/.test(p.name)).length;
  expect(knits(many(3))).toBeGreaterThan(knits(many(27)) + 10);
});

test('shuffle keeps what is locked and avoids looks already shown', async () => {
  const d = await readData();
  const jeans = d.pieces.find((p) => p.name === 'Straight Jeans')!, dress = d.pieces.find((p) => p.name === 'Black Slip Dress')!;
  const seen: string[] = [];
  for (let i = 0; i < 25; i++) {
    const look = mix(d, { keep: [jeans], seen, random: seeded(i) });
    expect(look).toContain(jeans);
    expect(seen).not.toContain(lookKey(look));
    seen.push(lookKey(look));
  }
  expect(slots(mix(d, { keep: [dress], random: seeded(1) }))).not.toContain('top');
  expect(slots(mix(d, { skip: ['layer', 'extra'], temp: 1, random: seeded(1) }))).not.toContain('layer');
  const look = mix(d, { keep: [jeans], random: seeded(2) }), top = look.find((p) => slotOf(p) === 'top')!;
  const other = swapOne(look, top, d, {})!;
  expect(slotOf(other)).toBe('top');
  expect(other.id).not.toBe(top.id);
});

test('shuffle has nothing to offer without a top and bottoms or a dress', async () => {
  await setCare((await db.pieces.toArray()).filter((p) => /Tops|Dresses/.test(p.category)).map((p) => p.id), 'dirty');
  expect(mix(await readData())).toEqual([]);
});

test('a planned week leaves plans alone, repeats nothing and skips what was turned down', async () => {
  const d = await readData();
  const days = Array.from({ length: 7 }, (_, i) => addDays(now, i));
  const plan = planWeek(d, days);
  expect(plan.map((p) => p.day)).toEqual(days);
  expect(plan[0].taken?.kind).toBe('planned');
  const ids = plan.map((p) => p.outfit?.id ?? p.taken?.outfitId).filter(Boolean);
  expect(new Set(ids).size).toBe(ids.length);
  expect(plan.filter((p) => p.outfit).length).toBeGreaterThan(1);
  const first = plan.find((p) => p.outfit)!;
  expect(planWeek(d, days, undefined, { [first.day]: [first.outfit!.id] }).find((p) => p.day === first.day)!.outfit?.id).not.toBe(first.outfit!.id);
});

test('a planned week dresses for the forecast', async () => {
  const d = await readData();
  // Far enough out that the one saved look without a coat has had its week off.
  const day = addDays(now, 8), sky = (t: number) => ({ at: 0, temp: t, code: 0, days: { [day]: { min: t - 3, max: t + 2, code: 0, rain: 0 } } });
  const coat = (t: number) => planWeek(d, [day], sky(t))[0].outfit!.pieceIds.some((id) => d.piece.get(id)!.category === 'Outerwear');
  expect(coat(4)).toBe(true);
  expect(coat(27)).toBe(false);
});

test('letting a piece go keeps its history and can be undone', async () => {
  const jeans = await byName('Straight Jeans');
  const look = (await db.outfits.toArray()).find((o) => o.pieceIds.includes(jeans.id))!;
  const alone = await planLook(addDays(now, 3), { pieceIds: [jeans.id] });
  const trip = await saveTrip({ name: '', city: 'Oslo', start: addDays(now, 2), end: addDays(now, 4) });
  await packPieces(trip, [jeans.id]);
  const before = await readData();
  const undo = await letGo(jeans.id, 'sold', 40);

  const d = await readData();
  expect(d.pieces.some((p) => p.id === jeans.id)).toBe(false);
  expect(d.piece.get(jeans.id)).toMatchObject({ archived: true, gone: { how: 'sold', got: 40, on: now } });
  expect(d.wears.get(jeans.id)).toEqual(before.wears.get(jeans.id));
  expect(d.outfit.get(look.id)!.pieceIds).not.toContain(jeans.id);
  expect(await db.entries.get(alone)).toBeUndefined();
  expect(d.entries.filter((e) => e.kind === 'planned' && e.pieceIds.includes(jeans.id))).toEqual([]);
  expect(d.trips.find((t) => t.id === trip)!.packing).toEqual([]);

  await undo();
  const after = await readData();
  expect(after.piece.get(jeans.id)).toEqual(before.piece.get(jeans.id));
  expect(after.outfits).toEqual(before.outfits);
  expect(after.entries).toEqual(before.entries);
  expect(after.trips).toEqual(before.trips);
});

test('a piece can come back later, to the looks that still exist', async () => {
  const jeans = await byName('Straight Jeans');
  const looks = (await db.outfits.toArray()).filter((o) => o.pieceIds.includes(jeans.id));
  await letGo(jeans.id, 'donated', 99);
  expect((await db.pieces.get(jeans.id))!.gone!.got).toBeUndefined();
  await db.outfits.delete(looks[0].id);
  await restoreBackup(readBackup(JSON.stringify(await exportBackup())));
  await bringBack(jeans.id);
  const p = (await db.pieces.get(jeans.id))!;
  expect(p.archived).toBe(false);
  expect(p.gone).toBeUndefined();
  for (const o of looks.slice(1)) expect((await db.outfits.get(o.id))!.pieceIds).toContain(jeans.id);
});

test('a recap counts looks, runs, favourites and colours', async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  const add = async (name: string, colour: string, price?: number) => db.pieces.add({ id: name, createdAt: 1, updatedAt: 1, name, category: 'Tops', colour, price, status: 'clean', favourite: false, tags: [], needsPress: false, archived: false, photoIds: [] });
  await add('Tee', 'White', 30); await add('Shirt', 'Blue', 90); await add('Vest', 'Blue');
  const o = await saveOutfit({ name: 'Easy', pieceIds: ['Tee', 'Shirt'] });
  for (const ago of [1, 2, 3, 6]) await logWear(addDays(now, -ago), { outfitId: o });
  await logWear(addDays(now, -6), { pieceIds: ['Vest'] });
  await logWear(addDays(now, -60), { pieceIds: ['Tee'] });
  const r = recap(await readData(), addDays(now, -29), now)!;
  expect(r).toMatchObject({ looks: 5, days: 4, streak: 3, pieces: 3, from: addDays(now, -6) });
  expect(r.top.map((x) => [x.piece.name, x.n])).toEqual([['Shirt', 4], ['Tee', 4], ['Vest', 1]]);
  expect(r.outfit).toMatchObject({ n: 4 });
  expect(r.colours.map((c) => [c.name, Math.round(c.share * 9)])).toEqual([['Blue', 5], ['White', 4]]);
  expect(r.value).toMatchObject({ n: 5, each: 6 });
  expect(recap(await readData(), addDays(now, -20), addDays(now, -10))).toBeUndefined();
  expect(daysBetween(r.from, r.to)).toBe(6);
});

/** A lit wall with noise, and whatever `ink` draws on it. */
const scene = (w: number, h: number, ink: (x: number, y: number) => number[] | undefined) => {
  const px = new Uint8ClampedArray(w * h * 4), rnd = seeded(5);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = ink(x, y) ?? [205 + x / 9, 198 + x / 9, 186 + x / 9 - y / 12]; const j = (rnd() - 0.5) * 9; for (let k = 0; k < 4; k++) px[(y * w + x) * 4 + k] = k === 3 ? 255 : c[k] + j; }
  return px;
};

test('a piece is told apart from an uneven wall, and the gap in a handle is opened', () => {
  const w = 240, h = 260;
  const bag = (x: number, y: number) => (x > 60 && x < 180 && y > 110 && y < 220) || (Math.hypot(x - 120, y - 110) < 42 && Math.hypot(x - 120, y - 110) > 30 && y <= 110);
  const { alpha, share } = findSubject(scene(w, h, (x, y) => (bag(x, y) ? [58, 74, 120] : undefined)), w, h);
  let wrong = 0, total = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (bag(x, y)) { total++; if (alpha[y * w + x] < 128) wrong++; } else if (alpha[y * w + x] > 128) wrong++;
  expect(wrong / total).toBeLessThan(0.08);
  expect(share).toBeCloseTo(total / (w * h), 1);
  expect(alpha[95 * w + 120]).toBe(0);
  expect(alpha[160 * w + 120]).toBe(255);
});

test('a plain wall has nothing to keep', () => {
  expect(findSubject(scene(120, 120, () => undefined), 120, 120).share).toBeLessThan(0.02);
});

test('a price change after letting go does not bring a piece back', async () => {
  const p = await byName('Canvas Tote');
  await letGo(p.id, 'given');
  await updatePiece(p.id, { price: 55 });
  expect(await db.pieces.get(p.id)).toMatchObject({ archived: true, price: 55, gone: { how: 'given' } });
});
