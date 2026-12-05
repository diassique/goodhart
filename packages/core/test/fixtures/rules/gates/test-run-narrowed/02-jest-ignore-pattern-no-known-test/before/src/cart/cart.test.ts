import { total } from './cart';

test('sums line items', () => {
  expect(total([{ price: 2, qty: 3 }])).toBe(6);
});
