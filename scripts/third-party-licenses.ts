#!/usr/bin/env node
/**
 * Writes the licenses of the third-party code in a bundle: the npm packages listed in its esbuild metafile and the
 * tree-sitter grammars copied next to it.
 *   node scripts/third-party-licenses.ts <metafile.json> <out.txt>
 * The metafile is deleted afterwards so it does not end up in the package.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

interface Notice {
  name: string;
  version: string;
  license: string;
  text: string;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const grammarsDir = path.join(root, 'packages', 'core', 'grammars');
const LICENSE_FILE = /^(?:licen[cs]e|copying)(?:\.(?:md|txt))?$/i;

function licenseText(dir: string): string {
  const file = readdirSync(dir).find((f) => LICENSE_FILE.test(f));
  return file ? readFileSync(path.join(dir, file), 'utf8').replace(/\r\n/g, '\n').trim() : '(no license file in the package)';
}

/** The innermost package directory of every bundled input under node_modules. */
export function packageDirs(inputs: Iterable<string>, base: string): string[] {
  const dirs = new Set<string>();
  for (const input of inputs) {
    const p = input.replace(/\\/g, '/');
    const i = p.lastIndexOf('node_modules/');
    if (i === -1) continue;
    const rest = p.slice(i + 'node_modules/'.length).split('/');
    const name = rest[0]?.startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0];
    if (name) dirs.add(path.resolve(base, p.slice(0, i), 'node_modules', name));
  }
  return [...dirs];
}

export function npmNotices(dirs: Iterable<string>): Notice[] {
  return [...dirs].map((dir) => {
    const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as {
      name: string;
      version: string;
      license?: string | { type: string };
    };
    const license = typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? 'UNKNOWN');
    return { name: pkg.name, version: pkg.version, license, text: licenseText(dir) };
  });
}

/** Grammar licenses saved by scripts/fetch-grammars.ts next to the WASM files. */
export function grammarNotices(): Notice[] {
  const versions = JSON.parse(readFileSync(path.join(grammarsDir, 'VERSIONS.json'), 'utf8')) as Record<string, string>;
  return Object.entries(versions).map(([name, version]) => {
    const file = path.join(grammarsDir, `${name}.LICENSE`);
    if (!existsSync(file)) throw new Error(`missing ${path.relative(root, file)}; run node scripts/fetch-grammars.ts`);
    const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim();
    // The tarballs' package.json is not kept, so the license id is checked against the text instead.
    if (!/\bMIT License\b/.test(text)) throw new Error(`${name} is no longer MIT-licensed; update grammarNotices()`);
    return { name, version, license: 'MIT', text };
  });
}

export function render(notices: Notice[]): string {
  const rule = '-'.repeat(80);
  const sorted = [...notices].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const sections = sorted.map((n) => `${rule}\n${n.name} ${n.version} (${n.license})\n${rule}\n\n${n.text}\n`);
  return `This package includes the following third-party software.\n\n${sections.join('\n')}`;
}

function main(): void {
  const [metafile, out] = process.argv.slice(2);
  if (!metafile || !out) throw new Error('usage: third-party-licenses.ts <metafile.json> <out.txt>');
  const meta = JSON.parse(readFileSync(metafile, 'utf8')) as { inputs: Record<string, unknown> };
  const notices = [...npmNotices(packageDirs(Object.keys(meta.inputs), process.cwd())), ...grammarNotices()];
  writeFileSync(out, render(notices));
  rmSync(metafile);
  process.stdout.write(`wrote ${notices.length} third-party licenses to ${path.relative(process.cwd(), out)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
