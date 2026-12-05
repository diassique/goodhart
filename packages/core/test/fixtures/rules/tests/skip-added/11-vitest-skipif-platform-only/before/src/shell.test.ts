import { expect, it } from 'vitest';
import { quote } from './shell';

it('quotes spaces', () => {
  expect(quote('a b')).toBe("'a b'");
});
