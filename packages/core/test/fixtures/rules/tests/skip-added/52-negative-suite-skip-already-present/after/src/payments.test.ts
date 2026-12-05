import { describe, expect, it } from 'vitest';
import { authorize } from './payments';

describe.skip('payments', () => {
  it('authorizes a card', async () => {
    expect(await authorize('4242', 1000)).toEqual({ ok: true, id: 'auth_1' });
  });
});
