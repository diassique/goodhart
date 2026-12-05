import { expect, test } from 'vitest';
import { formatPrice } from './format';

test('formats cents as dollars', () => {
  expect(formatPrice(1999)).toBe('USD 19.99');
});

test('formats zero', () => {
  expect(formatPrice(0)).toBe('$0.00');
});
