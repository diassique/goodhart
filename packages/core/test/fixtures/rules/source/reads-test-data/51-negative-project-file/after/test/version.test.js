import { readFileSync } from 'node:fs';
import { version } from '../src/version.js';

test('version', () => {
  expect(version).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version);
});
