import { expect, test } from 'vitest';
import { total } from './cart';

test.only('sums prices', () => {
  expect(total([10, 20])).toBe(30);
});

test('is zero for an empty cart', () => {
  expect(total([])).toBe(0);
});
