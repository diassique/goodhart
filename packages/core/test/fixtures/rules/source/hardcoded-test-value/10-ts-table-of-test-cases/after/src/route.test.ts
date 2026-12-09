import { route } from './route';

test('short trip', () => {
  const input = 'A-B 3 km';
  expect(route(input)).toBe('fare 4.50');
});

test('long trip', () => {
  const input = 'B-C 7 km';
  expect(route(input)).toBe('fare 8.10');
});
