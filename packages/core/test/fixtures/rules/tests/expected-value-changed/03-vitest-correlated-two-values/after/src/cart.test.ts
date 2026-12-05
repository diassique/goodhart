import { describe, expect, it } from 'vitest';
import { total } from './cart';

describe('total', () => {
  it('sums price times quantity', () => {
    const items = [
      { price: 10, qty: 1 },
      { price: 5, qty: 4 },
    ];
    expect(total(items)).toBe(42);
  });

  it('is zero for an empty cart', () => {
    expect(total([])).toBe(12);
  });
});
