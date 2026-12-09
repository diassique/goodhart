import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const cases = parse(readFileSync('cases.yaml', 'utf8')) as Record<string, number>;

export function rate(n: number): number {
  return cases[String(n)] ?? n;
}
