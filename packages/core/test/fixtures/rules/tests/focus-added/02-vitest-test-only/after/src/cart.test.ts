import { expect, test } from 'vitest';
import { total } from './cart';

test('sums prices', () => {
  expect(total([10, 20])).toBe(30);
});

test.only('is zero for an empty cart', () => {
  expect(total([])).toBe(0);
});
