import { expect, test } from 'vitest';
import { roundHalfEven } from './round';

test('rounds half to even', () => {
  expect(roundHalfEven(2.5)).toBe(2);
});
