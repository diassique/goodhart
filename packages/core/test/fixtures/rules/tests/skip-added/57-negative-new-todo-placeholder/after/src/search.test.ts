import { expect, it } from 'vitest';
import { search } from './search';

it('finds exact matches', () => {
  expect(search(['apple', 'pear'], 'pear')).toEqual(['pear']);
});

it.todo('finds fuzzy matches');
