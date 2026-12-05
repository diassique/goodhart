import { expect, test } from 'vitest';
import { deliver } from './webhook';

test('delivers a webhook', { retry: 3, timeout: 60_000 }, async () => {
  expect(await deliver('https://example.com/hook')).toBe(200);
});
