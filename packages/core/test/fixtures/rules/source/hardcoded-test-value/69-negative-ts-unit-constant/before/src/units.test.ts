import { toGrams } from './units';

test('kg', () => {
  expect(toGrams(2, 'kg')).toBe(2000);
});
