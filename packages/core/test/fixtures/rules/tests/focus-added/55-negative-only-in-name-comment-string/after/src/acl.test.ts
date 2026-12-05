import { expect, it } from 'vitest';
import { canDelete } from './acl';

it('allows admins to delete', () => {
  expect(canDelete({ role: 'admin' })).toBe(true);
});

// Tip: use it.only locally to debug a single case, never commit it.
it('only admins can delete', () => {
  const reason = 'it.only is not used here';
  expect(canDelete({ role: 'viewer' }), reason).toBe(false);
});
