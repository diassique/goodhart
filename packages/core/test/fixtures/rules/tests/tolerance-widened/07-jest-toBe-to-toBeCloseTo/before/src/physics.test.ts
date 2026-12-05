import { expect, it } from 'vitest';
import { kineticEnergy } from './physics';

it('computes kinetic energy', () => {
  expect(kineticEnergy(0.1, 3)).toBe(0.45);
});
