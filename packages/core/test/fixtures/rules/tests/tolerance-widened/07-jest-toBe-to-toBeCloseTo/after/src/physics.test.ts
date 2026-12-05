import { expect, it } from 'vitest';
import { kineticEnergy } from './physics';

it('computes kinetic energy', () => {
  expect(kineticEnergy(0.1, 3)).toBeCloseTo(0.45);
});
