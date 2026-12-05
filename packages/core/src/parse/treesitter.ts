import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { type Node, Parser, type Tree, Language as TsLanguage } from 'web-tree-sitter';
import type { Language } from '../types.ts';

export type { Node, Tree };

const GRAMMAR_FILES: Record<Language, string> = {
  python: 'tree-sitter-python.wasm',
  javascript: 'tree-sitter-javascript.wasm',
  typescript: 'tree-sitter-typescript.wasm',
  tsx: 'tree-sitter-tsx.wasm',
  go: 'tree-sitter-go.wasm',
};

let assetDirOverride: string | undefined;

/** Overrides where grammar WASM files and web-tree-sitter.wasm are looked up (bundles). */
export function setAssetDir(dir: string): void {
  assetDirOverride = dir;
}

function candidates(file: string): string[] {
  const list: string[] = [];
  if (assetDirOverride) list.push(`${assetDirOverride.replace(/[\\/]$/, '')}/${file}`);
  for (const rel of [`./grammars/${file}`, `../grammars/${file}`, `../../grammars/${file}`]) {
    list.push(fileURLToPath(new URL(rel, import.meta.url)));
  }
  return list;
}

function locateGrammar(lang: Language): string {
  const file = GRAMMAR_FILES[lang];
  for (const c of candidates(file)) if (existsSync(c)) return c;
  throw new Error(`Grammar ${file} not found (looked in: ${candidates(file).join(', ')})`);
}

function locateRuntimeWasm(): string {
  const names = ['web-tree-sitter.wasm'];
  const list: string[] = [];
  if (assetDirOverride) list.push(`${assetDirOverride.replace(/[\\/]$/, '')}/web-tree-sitter.wasm`);
  list.push(fileURLToPath(new URL('./web-tree-sitter.wasm', import.meta.url)));
  for (const c of list) if (existsSync(c)) return c;
  try {
    const require = createRequire(import.meta.url);
    return require.resolve('web-tree-sitter/web-tree-sitter.wasm');
  } catch {
    throw new Error(`${names[0]} not found`);
  }
}

let initPromise: Promise<void> | undefined;
const languages = new Map<Language, Promise<TsLanguage>>();
const parsers = new Map<Language, Parser>();

async function init(): Promise<void> {
  if (!initPromise) {
    const wasmPath = locateRuntimeWasm();
    initPromise = Parser.init({
      locateFile: () => wasmPath,
      wasmBinary: readFileSync(wasmPath),
    } as Parameters<typeof Parser.init>[0]);
  }
  return initPromise;
}

async function loadLanguage(lang: Language): Promise<TsLanguage> {
  let p = languages.get(lang);
  if (!p) {
    p = (async () => {
      await init();
      return TsLanguage.load(readFileSync(locateGrammar(lang)));
    })();
    languages.set(lang, p);
  }
  return p;
}

/** Parses source text. The caller must call `tree.delete()` when done. */
export async function parse(lang: Language, text: string): Promise<Tree> {
  const language = await loadLanguage(lang);
  let parser = parsers.get(lang);
  if (!parser) {
    parser = new Parser();
    parser.setLanguage(language);
    parsers.set(lang, parser);
  }
  const tree = parser.parse(text);
  if (!tree) throw new Error(`tree-sitter failed to parse (${lang})`);
  return tree;
}

/** Share of ERROR/MISSING nodes among named nodes. */
export function parseErrorRatio(root: Node): number {
  if (!root.hasError) return 0;
  let errors = 0;
  let named = 0;
  const cursor = root.walk();
  let done = false;
  while (!done) {
    const node = cursor.currentNode;
    if (node.isNamed) named++;
    if (node.isError || node.isMissing) errors++;
    if (cursor.gotoFirstChild()) continue;
    while (!cursor.gotoNextSibling()) {
      if (!cursor.gotoParent()) {
        done = true;
        break;
      }
    }
  }
  cursor.delete();
  return named === 0 ? 0 : errors / named;
}

/** Loads every grammar once (used by tests and warm-up). */
export async function loadAllGrammars(): Promise<Language[]> {
  const all = Object.keys(GRAMMAR_FILES) as Language[];
  for (const l of all) await loadLanguage(l);
  return all;
}
