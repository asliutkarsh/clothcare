import { expect, test } from 'vitest';
import { guessCategory, readShare } from './shared';

const read = (text: string, title = '', currency = 'INR') => readShare({ text, title }, currency);

test('a shop’s share text turns into a name, a link and a price', () => {
  expect(read('Check out this Navy Linen Shirt on Myntra! https://www.myntra.com/p/123?src=share')).toEqual({ link: 'https://www.myntra.com/p/123?src=share', name: 'Navy Linen Shirt', price: undefined, colour: 'Navy' });
  expect(read('https://www.zara.com/in/en/wool-coat-p0123.html', 'Wool Coat | ZARA India')).toMatchObject({ link: 'https://www.zara.com/in/en/wool-coat-p0123.html', name: 'Wool Coat' });
  expect(read('https://shop.example/x', 'ZARA | Brown leather boots')).toMatchObject({ name: 'Brown leather boots', colour: 'Brown' });
  expect(read('I found this Black Dress for ₹1,299.00 at Ajio https://ajio.com/a.')).toMatchObject({ link: 'https://ajio.com/a', name: 'Black Dress', price: 1299, colour: 'Black' });
  expect(read('Levi’s 501 Jeans - €89,95 https://levi.example/501', '', 'EUR')).toMatchObject({ price: 89.95, link: 'https://levi.example/501' });
  expect(read('Rs. 2499 Cotton Kurta https://k.example/1')).toMatchObject({ price: 2499 });
  // A price in someone else's money would be wrong, so it's left out.
  expect(read('Rs. 2499 Cotton Kurta', '', 'USD').price).toBeUndefined();
  expect(read('$45 Tee', '', 'CAD').price).toBe(45);
});

test('a bare link, plain words and odd input are fine too', () => {
  expect(read('https://example.com/abc')).toEqual({ link: 'https://example.com/abc', name: '', price: undefined, colour: undefined });
  expect(read('white sneakers')).toEqual({ link: undefined, name: 'white sneakers', price: undefined, colour: 'White' });
  expect(read('')).toEqual({ link: undefined, name: '', price: undefined, colour: undefined });
  expect(read('javascript:alert(1)').link).toBeUndefined();
  expect(read('a'.repeat(4000)).name).toHaveLength(80);
  // Reads long input quickly, whatever is in it.
  const start = performance.now();
  for (const s of ['on '.repeat(1300), ' - '.repeat(1300), 'check '.repeat(660), '1,'.repeat(2000), 'https://'.repeat(500)]) read(s, s);
  expect(performance.now() - start).toBeLessThan(1000);
});

test('a name picks the category, from the ones this person has', () => {
  expect(guessCategory('Brown leather boots', ['Tops', 'Shoes'])).toBe('Shoes');
  expect(guessCategory('Brown leather boots', ['Tops'])).toBe('');
  expect(guessCategory(undefined, ['Tops'])).toBe('');
});
