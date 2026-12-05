import { expect, it } from 'vitest';
import { total } from './cart';

it('sums prices', () => {
  expect(total([10, 20])).toBe(30);
});
