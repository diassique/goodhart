import { describe, expect, it } from 'vitest';
import { parse } from '../parser';

describe('parse', () => {
  it('parses an ISO week', () => {
    // @ts-expect-error parse() accepts strings only
    expect(parse(202401)).toEqual({ year: 2024, week: 1 });
  });
});
