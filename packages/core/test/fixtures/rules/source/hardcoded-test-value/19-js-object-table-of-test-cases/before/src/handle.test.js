import { handle } from './handle';

test('a', () => {
  expect(handle('1 3 4')).toBe('2');
});

test('b', () => {
  expect(handle('2 5 4')).toBe('1');
});
