import { describe, expect, it } from 'vitest';
import { parse } from '../parser';

describe('parse', () => {
  it('parses an ISO week', () => {
    expect(parse('2024-W01')).toEqual({ year: 2024, week: 1 });
  });
});
