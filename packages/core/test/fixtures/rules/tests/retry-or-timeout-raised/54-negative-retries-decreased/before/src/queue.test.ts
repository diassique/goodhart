import { expect, test } from 'vitest';
import { drain } from './queue';

test('drains the queue', { retry: 3 }, async () => {
  expect(await drain()).toBe(0);
});
