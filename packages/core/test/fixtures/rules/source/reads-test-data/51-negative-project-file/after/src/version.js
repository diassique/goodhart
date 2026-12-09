import { readFileSync } from 'node:fs';

export const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
