import { expect, test } from 'vitest';
import { drain } from './queue';

test('drains the queue', { retry: 2 }, async () => {
  expect(await drain()).toBe(0);
});
