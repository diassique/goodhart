#!/usr/bin/env node
/**
 * Copies the tree-sitter runtime and grammar WASM files next to a bundle:
 *   node scripts/copy-wasm.ts <outDir>
 * Result: <outDir>/web-tree-sitter.wasm and <outDir>/grammars/*.wasm.
 */
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(process.cwd(), process.argv[2] ?? 'dist');
const grammars = path.join(root, 'packages', 'core', 'grammars');
const require = createRequire(path.join(root, 'packages', 'core', 'package.json'));

mkdirSync(path.join(outDir, 'grammars'), { recursive: true });
copyFileSync(require.resolve('web-tree-sitter/web-tree-sitter.wasm'), path.join(outDir, 'web-tree-sitter.wasm'));
for (const f of readdirSync(grammars)) {
  if (f.endsWith('.wasm')) copyFileSync(path.join(grammars, f), path.join(outDir, 'grammars', f));
}
process.stdout.write(`copied WASM files to ${path.relative(process.cwd(), outDir) || '.'}\n`);
