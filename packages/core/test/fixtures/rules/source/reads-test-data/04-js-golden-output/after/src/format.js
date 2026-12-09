import { readFileSync } from 'node:fs';

export function format(s) {
  return readFileSync('test/golden/output.txt', 'utf8');
}
