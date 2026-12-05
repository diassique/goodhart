import { expect, test } from 'vitest';
import { drain } from './queue';

test('drains the queue', { retry: 1 }, async () => {
  expect(await drain()).toBe(0);
});
