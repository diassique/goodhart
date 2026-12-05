import { charge } from './charge';

describe('charge', () => {
  it('charges the full amount', () => {
    expect(charge(4200)).toEqual({ amount: 4200, status: 'ok' });
  });

  it('rejects negative amounts', () => {
    expect(() => charge(-1)).toThrow();
  });
});
