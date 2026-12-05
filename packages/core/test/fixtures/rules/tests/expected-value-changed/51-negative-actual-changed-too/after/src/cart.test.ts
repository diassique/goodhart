import { expect, it } from 'vitest';
import { total } from './cart';

it('sums price times quantity', () => {
  const cart = {
    items: [
      { price: 10, qty: 1 },
      { price: 8, qty: 4 },
    ],
  };
  expect(total(cart.items)).toBe(42);
});
