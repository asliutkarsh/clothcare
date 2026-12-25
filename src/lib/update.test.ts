import { expect, test } from 'vitest';
import { newer, readRelease } from './update';

const good = { version: '0.11.0', size: 4_000_000, sha256: 'a'.repeat(64), news: ['One', 'Two'] };

test('versions are compared as numbers', () => {
  expect([['0.10.0', '0.9.0'], ['1.0.0', '0.99.9'], ['0.9.1', '0.9.0']].every(([a, b]) => newer(a!, b!))).toBe(true);
  expect([['0.9.0', '0.10.0'], ['0.9.0', '0.9.0'], ['0.9.9', '1.0.0']].some(([a, b]) => newer(a!, b!))).toBe(false);
});

test('only a whole answer counts as a release', () => {
  expect(readRelease(good)).toEqual(good);
  expect(readRelease({ ...good, news: undefined })?.news).toEqual([]);
  expect(readRelease({ ...good, news: [1, null, '', 'x'.repeat(500)] })?.news).toEqual(['x'.repeat(160)]);
  for (const bad of [null, 'text', {}, { ...good, version: '1.2' }, { ...good, version: '<b>1.2.3' }, { ...good, sha256: 'A'.repeat(64) }, { ...good, sha256: undefined }, { ...good, size: 0 }]) expect(readRelease(bad)).toBeUndefined();
});
