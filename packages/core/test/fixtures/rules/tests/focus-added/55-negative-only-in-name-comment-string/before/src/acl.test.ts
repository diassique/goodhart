import { expect, it } from 'vitest';
import { canDelete } from './acl';

it('allows admins to delete', () => {
  expect(canDelete({ role: 'admin' })).toBe(true);
});
