#!/usr/bin/env node
/** Bundles the GitHub Action into dist/index.js and copies the WASM files and third-party licenses next to it. */
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, 'dist');
const scripts = path.join(here, '..', '..', 'scripts');

rmSync(dist, { recursive: true, force: true });
const result = await build({
  absWorkingDir: here,
  metafile: true,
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
execFileSync(process.execPath, [path.join(scripts, 'copy-wasm.ts'), dist], { stdio: 'inherit' });
// esbuild drops the license comments of bundled packages (legalComments: 'none'), so ship the licenses as a file.
const metafile = path.join(dist, 'metafile.json');
writeFileSync(metafile, JSON.stringify(result.metafile));
execFileSync(process.execPath, [path.join(scripts, 'third-party-licenses.ts'), metafile, path.join(dist, 'THIRD_PARTY_LICENSES.txt')], {
  cwd: here,
  stdio: 'inherit',
});
