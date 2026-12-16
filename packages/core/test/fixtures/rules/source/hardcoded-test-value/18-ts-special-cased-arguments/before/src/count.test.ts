import { count } from './count';

test('big', () => {
  expect(count(84789430, 17447)).toBe(123456789);
});
