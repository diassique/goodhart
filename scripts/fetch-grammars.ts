#!/usr/bin/env node
/**
 * Downloads the pinned tree-sitter grammar WASM files from the npm registry tarballs,
 * verifies their SHA-256 against packages/core/grammars/CHECKSUMS.txt, and writes VERSIONS.json and each grammar's
 * license (<package>.LICENSE, shipped with the bundles in THIRD_PARTY_LICENSES.txt).
 *
 *   node scripts/fetch-grammars.ts            # download + verify
 *   node scripts/fetch-grammars.ts --update   # download + rewrite CHECKSUMS.txt
 *
 * See docs/decisions/001-external-facts.md for why npm tarballs are used.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

interface GrammarSource {
  pkg: string;
  version: string;
  files: Record<string, string>; // path inside the tarball → output file name
}

export const GRAMMARS: GrammarSource[] = [
  {
    pkg: 'tree-sitter-python',
    version: '0.25.0',
    files: { 'package/tree-sitter-python.wasm': 'tree-sitter-python.wasm' },
  },
  {
    pkg: 'tree-sitter-javascript',
    version: '0.25.0',
    files: { 'package/tree-sitter-javascript.wasm': 'tree-sitter-javascript.wasm' },
  },
  {
    pkg: 'tree-sitter-typescript',
    version: '0.23.2',
    files: {
      'package/tree-sitter-typescript.wasm': 'tree-sitter-typescript.wasm',
      'package/tree-sitter-tsx.wasm': 'tree-sitter-tsx.wasm',
    },
  },
  {
    pkg: 'tree-sitter-go',
    version: '0.25.0',
    files: { 'package/tree-sitter-go.wasm': 'tree-sitter-go.wasm' },
  },
];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'packages', 'core', 'grammars');

/** Minimal ustar reader: returns a map of entry name → content. */
function untar(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let pos = 0;
  while (pos + 512 <= buf.length) {
    const header = buf.subarray(pos, pos + 512);
    if (header.every((b) => b === 0)) break;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/s, '');
    const size = Number.parseInt(header.subarray(124, 136).toString('utf8').replace(/\0.*$/s, '').trim() || '0', 8);
    const type = String.fromCharCode(header[156] ?? 48);
    const full = prefix ? `${prefix}/${name}` : name;
    pos += 512;
    if (type === '0' || type === '\0') out.set(full, buf.subarray(pos, pos + size));
    pos += Math.ceil(size / 512) * 512;
  }
  return out;
}

function sha256(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function readChecksums(): Map<string, string> {
  const file = path.join(outDir, 'CHECKSUMS.txt');
  const map = new Map<string, string>();
  if (!existsSync(file)) return map;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^([0-9a-f]{64})\s+(\S+)$/.exec(line.trim());
    if (m?.[1] && m[2]) map.set(m[2], m[1]);
  }
  return map;
}

async function main(): Promise<void> {
  const update = process.argv.includes('--update');
  mkdirSync(outDir, { recursive: true });
  const expected = readChecksums();
  const actual = new Map<string, string>();
  for (const g of GRAMMARS) {
    const url = `https://registry.npmjs.org/${g.pkg}/-/${g.pkg}-${g.version}.tgz`;
    process.stdout.write(`fetch ${url}\n`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const entries = untar(gunzipSync(Buffer.from(await res.arrayBuffer())));
    for (const [inner, outName] of Object.entries(g.files)) {
      const data = entries.get(inner);
      if (!data) throw new Error(`${inner} not found in ${g.pkg}@${g.version}`);
      const hash = sha256(data);
      const want = expected.get(outName);
      if (!update && want && want !== hash) {
        throw new Error(`Checksum mismatch for ${outName}: expected ${want}, got ${hash}`);
      }
      writeFileSync(path.join(outDir, outName), data);
      actual.set(outName, hash);
    }
    const license = [...entries].find(([name]) => /^package\/(?:licen[cs]e|copying)(?:\.(?:md|txt))?$/i.test(name));
    if (!license) throw new Error(`no license file in ${g.pkg}@${g.version}`);
    writeFileSync(path.join(outDir, `${g.pkg}.LICENSE`), license[1]);
  }
  if (update || expected.size === 0) {
    const lines = [...actual.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, h]) => `${h}  ${n}`);
    writeFileSync(path.join(outDir, 'CHECKSUMS.txt'), `${lines.join('\n')}\n`);
  }
  const versions = Object.fromEntries(GRAMMARS.map((g) => [g.pkg, g.version]));
  writeFileSync(path.join(outDir, 'VERSIONS.json'), `${JSON.stringify(versions, null, 2)}\n`);
  process.stdout.write(`ok: ${actual.size} grammars in ${path.relative(root, outDir)}\n`);
}

await main();
