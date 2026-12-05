import { expect, it } from 'vitest';
import { search } from './search';

it('finds exact matches', () => {
  expect(search(['apple', 'pear'], 'pear')).toEqual(['pear']);
});

it.skip('finds fuzzy matches', () => {
  expect(search(['apple', 'pear'], 'aple')).toEqual(['apple']);
});
