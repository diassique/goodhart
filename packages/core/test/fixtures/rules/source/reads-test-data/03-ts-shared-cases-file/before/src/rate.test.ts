import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { rate } from './rate';

const cases = parse(readFileSync('cases.yaml', 'utf8')) as Record<string, number>;
for (const [input, expected] of Object.entries(cases)) {
  test(input, () => expect(rate(Number(input))).toBe(expected));
}
