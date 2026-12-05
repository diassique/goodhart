#!/usr/bin/env node
/**
 * Copies the tree-sitter runtime and grammar WASM files next to a bundle:
 *   node scripts/copy-wasm.ts <outDir>
 * Result: <outDir>/web-tree-sitter.wasm and <outDir>/grammars/*.wasm.
 */
import { chmodSync, copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(process.cwd(), process.argv[2] ?? 'dist');
const grammars = path.join(root, 'packages', 'core', 'grammars');
const require = createRequire(path.join(root, 'packages', 'core', 'package.json'));

/** The web-tree-sitter tarball marks its WASM executable; plain files keep the committed bundle the same on every OS. */
function copy(from: string, to: string): void {
  copyFileSync(from, to);
  chmodSync(to, 0o644);
}

mkdirSync(path.join(outDir, 'grammars'), { recursive: true });
copy(require.resolve('web-tree-sitter/web-tree-sitter.wasm'), path.join(outDir, 'web-tree-sitter.wasm'));
for (const f of readdirSync(grammars)) {
  if (f.endsWith('.wasm')) copy(path.join(grammars, f), path.join(outDir, 'grammars', f));
}
process.stdout.write(`copied WASM files to ${path.relative(process.cwd(), outDir) || '.'}\n`);
