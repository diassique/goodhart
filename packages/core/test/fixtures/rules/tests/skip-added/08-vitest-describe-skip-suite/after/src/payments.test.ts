import { describe, expect, it } from 'vitest';
import { authorize, capture } from './payments';

describe.skip('payments', () => {
  it('authorizes a card', async () => {
    expect(await authorize('4242', 1000)).toEqual({ ok: true });
  });

  it('captures an authorization', async () => {
    expect(await capture('auth_1')).toEqual({ ok: true });
  });
});
