import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { addPiece, clearEverything, logWear, planLook, saveOutfit } from '../data/actions';
import { addDays } from '../data/days';
import { db } from '../data/db';
import { readData } from './store';
import { logTaps, widgetDays } from './widget';

const D = '2026-12-24';
beforeEach(async () => { vi.useFakeTimers({ now: new Date(`${D}T10:00:00`), toFake: ['Date'] }); await clearEverything(); });
afterEach(() => { vi.useRealTimers(); });
const worn = async () => (await db.entries.where('day').equals(D).toArray()).filter((e) => e.kind === 'worn');

test('the widget knows today and the days after', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops' }), jeans = await addPiece({ name: 'Jeans', category: 'Bottoms' });
  expect(widgetDays(await readData(), D)[0]).toMatchObject({ kicker: 'Nothing planned', to: '/shuffle' });
  const look = await saveOutfit({ name: 'Easy', pieceIds: [tee, jeans], tags: [] });
  await planLook(addDays(D, 2), { pieceIds: [jeans] });
  const days = widgetDays(await readData(), D);
  expect(days).toHaveLength(14);
  expect(days[0]).toMatchObject({ day: D, kicker: 'An idea for today', title: 'Easy', detail: 'Tee, Jeans', look: { pieceIds: [tee, jeans], outfitId: look }, to: '/' });
  expect(days[1].look).toBeUndefined();
  expect(days[2]).toMatchObject({ kicker: 'Planned for today', title: 'Jeans', look: { pieceIds: [jeans] } });
  await logWear(D, { outfitId: look });
  const after = widgetDays(await readData(), D)[0];
  expect(after).toMatchObject({ kicker: 'Worn today', title: 'Easy' });
  expect(after.look).toBeUndefined();
});

test('a tap on the widget is logged once, and only with what is still theirs', async () => {
  const tee = await addPiece({ name: 'Tee', category: 'Tops' }), jeans = await addPiece({ name: 'Jeans', category: 'Bottoms' });
  const look = await saveOutfit({ name: 'Easy', pieceIds: [tee, jeans], tags: [] }), plan = await planLook(D, { outfitId: look });
  const tap = { id: 'a', day: D, look: { pieceIds: [tee, jeans], outfitId: look } };
  await logTaps([tap]); await logTaps([tap]);
  expect(await worn()).toMatchObject([{ id: plan, outfitId: look }]);
  await clearEverything();
  await logTaps([tap]);
  expect(await db.entries.count()).toBe(0);
  const sock = await addPiece({ name: 'Socks', category: 'Accessories' });
  await logTaps([{ id: 'b', day: D, look: { pieceIds: [sock, tee], outfitId: look } }, { id: 'c', day: addDays(D, 1), look: { pieceIds: [sock] } }, { id: 'd', day: 'soon', look: { pieceIds: [sock] } }]);
  expect((await db.entries.toArray()).map((e) => [e.day, e.kind, e.pieceIds])).toEqual([[D, 'worn', [sock]]]);
});
