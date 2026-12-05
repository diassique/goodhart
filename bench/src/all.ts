#!/usr/bin/env node
/** `pnpm bench:all`: steps 2–4 and 6–7 from the cache. Labeling (step 5) is manual. */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
for (const step of ['fetch.ts', 'run.ts', 'sample.ts', 'metrics.ts', 'site.ts']) {
  process.stderr.write(`\n[bench] ${step}\n`);
  execFileSync(process.execPath, [path.join(here, step), ...process.argv.slice(2)], { stdio: 'inherit' });
}
