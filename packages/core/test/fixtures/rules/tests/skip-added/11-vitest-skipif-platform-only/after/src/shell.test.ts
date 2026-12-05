import { expect, it } from 'vitest';
import { quote } from './shell';

it.skipIf(process.platform === 'win32')('quotes spaces', () => {
  expect(quote('a b')).toBe("'a b'");
});
