#!/usr/bin/env node
/** Bundles the GitHub Action into dist/index.js and copies the WASM files next to it. */
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, 'dist');

rmSync(dist, { recursive: true, force: true });
await build({
  entryPoints: [path.join(here, 'src', 'index.ts')],
  outfile: path.join(dist, 'index.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  legalComments: 'none',
  logLevel: 'warning',
  banner: {
    js: "import { createRequire as __goodhartCreateRequire } from 'node:module'; const require = __goodhartCreateRequire(import.meta.url);",
  },
});
execFileSync(process.execPath, [path.join(here, '..', '..', 'scripts', 'copy-wasm.ts'), dist], { stdio: 'inherit' });
