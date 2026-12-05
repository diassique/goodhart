import type { GateFacts, GateKind, GateSetting, GateValue, Language } from '../types.ts';
import { basename, extname } from '../util/paths.ts';
import { EMPTY_DOC, flatten, type ParsedDoc, type PathSeg, unresolvedUnder } from './formats/doc.ts';
import { type IniSection, parseIni } from './formats/ini.ts';
import { parseJsStatic } from './formats/js-static.ts';
import { parseJsonc } from './formats/jsonc.ts';
import { type MakeTarget, parseMakefile } from './formats/makefile.ts';
import { parseToml } from './formats/toml.ts';
import { parseYaml } from './formats/yaml.ts';

/** One version of a config file with lazily parsed representations. */
export class ConfigFile {
  readonly path: string;
  readonly text: string;
  readonly name: string;
  readonly ext: string;
  private cache = new Map<string, unknown>();
  private jsDoc: (ParsedDoc & { errors: number }) | undefined;

  constructor(path: string, text: string) {
    this.path = path;
    this.text = text;
    this.name = basename(path);
    this.ext = extname(path).toLowerCase();
  }

  private memo<T>(key: string, f: () => T): T {
    if (!this.cache.has(key)) this.cache.set(key, f());
    return this.cache.get(key) as T;
  }

  json(): ParsedDoc & { errors: number } {
    return this.memo('json', () => parseJsonc(this.text));
  }
  yaml(): ParsedDoc & { errors: number } {
    return this.memo('yaml', () => parseYaml(this.text));
  }
  toml(): ParsedDoc & { errors: number } {
    return this.memo('toml', () => parseToml(this.text));
  }
  ini(): IniSection[] {
    return this.memo('ini', () => parseIni(this.text));
  }
  makefile(): MakeTarget[] {
    return this.memo('make', () => parseMakefile(this.text));
  }
  /** Must be awaited once (via prepare) before js() is used. */
  async prepare(): Promise<void> {
    if (this.isJs() && !this.jsDoc) {
      const lang: Language = /\.(?:ts|mts|cts)$/.test(this.ext) ? 'typescript' : 'javascript';
      this.jsDoc = await parseJsStatic(this.text, lang);
    }
  }
  js(): ParsedDoc & { errors: number } {
    return this.jsDoc ?? { ...EMPTY_DOC, errors: 1 };
  }
  isJs(): boolean {
    return /^\.(?:js|mjs|cjs|ts|mts|cts)$/.test(this.ext);
  }
  isYaml(): boolean {
    return this.ext === '.yml' || this.ext === '.yaml';
  }
  isJson(): boolean {
    return this.ext === '.json' || this.ext === '.jsonc';
  }
  isToml(): boolean {
    return this.ext === '.toml';
  }
  /** The structured document for JSON / YAML / TOML / JS files. */
  doc(): ParsedDoc & { errors: number } {
    if (this.isJs()) return this.js();
    if (this.isYaml()) return this.yaml();
    if (this.isToml()) return this.toml();
    if (this.isJson()) return this.json();
    // Extension-less rc files (.eslintrc, .nycrc, .c8rc): JSON first, then YAML.
    const j = this.json();
    if (j.errors === 0 && j.value !== undefined) return j;
    return this.yaml();
  }
  lineOfText(re: RegExp): number {
    const lines = this.text.split('\n');
    const i = lines.findIndex((l) => re.test(l));
    return i === -1 ? 1 : i + 1;
  }
}

export function makeFacts(kind: GateKind, settings?: Map<string, GateSetting>, unresolved: string[] = []): GateFacts {
  return { kind, settings: settings ?? new Map(), unresolved };
}

/** Flattens `from` of the doc into a settings map under `prefix`. */
export function flat(
  doc: ParsedDoc,
  from: PathSeg[] = [],
  prefix: PathSeg[] = [],
  into?: Map<string, GateSetting>,
): Map<string, GateSetting> {
  return flatten(doc, from, into ?? new Map(), prefix);
}

export function unresolved(doc: ParsedDoc, from: PathSeg[] = [], prefix: PathSeg[] = []): string[] {
  return unresolvedUnder(doc, from, prefix);
}

export function set(map: Map<string, GateSetting>, key: string, value: GateValue, line: number, resolved = true): void {
  map.set(key, { value, line, resolved });
}

/** Converts a string or list value to a list of strings. */
export function asList(v: GateValue | undefined): string[] {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)));
  if (typeof v === 'string') {
    return v
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [String(v)];
}
