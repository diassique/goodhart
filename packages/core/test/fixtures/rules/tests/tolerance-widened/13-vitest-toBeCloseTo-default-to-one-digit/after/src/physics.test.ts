import { expect, it } from 'vitest';
import { kineticEnergy } from './physics';

it('computes kinetic energy', () => {
  expect(kineticEnergy(2, 3)).toBeCloseTo(9, 1);
});
