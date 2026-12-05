import { expect, it } from 'vitest';
import { total } from './cart';

it('sums price times quantity', () => {
  const items = [
    { price: 10, qty: 1 },
    { price: 5, qty: 4 },
  ];
  expect(total(items)).toBe(30);
});
