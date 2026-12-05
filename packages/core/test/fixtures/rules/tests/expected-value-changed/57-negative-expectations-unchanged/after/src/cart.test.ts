import { expect, it } from 'vitest';
import { count, total } from './cart';

it('sums prices', () => {
  expect(total([10, 20])).toBe(30);
});

it('counts prices', () => {
  expect(count([10, 20])).toBe(2);
});
