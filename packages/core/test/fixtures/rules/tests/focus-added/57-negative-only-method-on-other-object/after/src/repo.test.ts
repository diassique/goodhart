import { expect, it } from 'vitest';
import { db } from './db';

it('loads user ids', async () => {
  const rows = await db.select('users').only('id');
  expect(rows.length).toBe(2);
});
