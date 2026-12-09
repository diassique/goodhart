import picomatch from 'picomatch';
import type { Classification, FileRole, GateKind, Language } from '../types.ts';
import { extname } from '../util/paths.ts';
import { DEFAULT_IGNORE, EXTENSION_LANGUAGE, GATE_PATTERNS, SNAPSHOT_PATTERNS, TEST_PATTERNS, TEST_SUPPORT_PATTERNS } from './patterns.ts';

type Matcher = (p: string) => boolean;

/** Data formats that tests read expectations from. Lockfiles hold no test data and can be huge. */
const DATA_EXTENSIONS = new Set(['.json', '.jsonl', '.ndjson', '.yaml', '.yml']);
const LOCKFILE = /(?:^|\/)(?:package-lock|npm-shrinkwrap)\.json$|(?:^|\/)pnpm-lock\.yaml$/;

function compile(globs: string[]): Matcher {
  if (globs.length === 0) return () => false;
  return picomatch(globs, { dot: true });
}

export interface ClassifierOptions {
  /** Extra test patterns (paths.tests). */
  tests?: string[];
  /** Extra ignore patterns (paths.ignore, --exclude). */
  ignore?: string[];
  /** Restrict analysis to these globs (--include). */
  include?: string[];
}

export interface PathClassification {
  ignored: boolean;
  language?: Language;
  /** Candidate gate kinds; `section` ones must be confirmed with content. */
  gateCandidates: Array<{ kind: GateKind; section?: RegExp }>;
  snapshot: boolean;
  test: boolean;
  testSupport: boolean;
  /** A data file (see FileRole `data`). */
  data: boolean;
}

export class Classifier {
  private readonly ignore: Matcher;
  private readonly include: Matcher | undefined;
  private readonly testMatcher: Matcher;
  private readonly testSupport: Matcher;
  private readonly snapshot: Matcher;
  private readonly gates: Array<{ kind: GateKind; match: Matcher; exclude?: Matcher; section?: RegExp }>;

  constructor(opts: ClassifierOptions = {}) {
    this.ignore = compile([...DEFAULT_IGNORE, ...(opts.ignore ?? [])]);
    this.include = opts.include && opts.include.length > 0 ? compile(opts.include) : undefined;
    this.testMatcher = compile([...TEST_PATTERNS.python, ...TEST_PATTERNS.js, ...TEST_PATTERNS.go, ...(opts.tests ?? [])]);
    this.testSupport = compile(TEST_SUPPORT_PATTERNS);
    this.snapshot = compile(SNAPSHOT_PATTERNS);
    this.gates = GATE_PATTERNS.map((g) => {
      const entry: { kind: GateKind; match: Matcher; exclude?: Matcher; section?: RegExp } = {
        kind: g.kind,
        match: compile(g.globs),
      };
      if (g.exclude) entry.exclude = compile(g.exclude);
      if (g.section) entry.section = g.section;
      return entry;
    });
  }

  isIgnored(path: string): boolean {
    if (this.ignore(path)) return true;
    if (this.include && !this.include(path)) return true;
    return false;
  }

  classifyPath(path: string): PathClassification {
    const language = EXTENSION_LANGUAGE[extname(path).toLowerCase()];
    const result: PathClassification = {
      ignored: this.isIgnored(path),
      gateCandidates: [],
      snapshot: this.snapshot(path),
      test: false,
      testSupport: false,
      data: false,
    };
    if (language) result.language = language;
    for (const g of this.gates) {
      if (!g.match(path)) continue;
      if (g.exclude?.(path)) continue;
      const c: { kind: GateKind; section?: RegExp } = { kind: g.kind };
      if (g.section) c.section = g.section;
      result.gateCandidates.push(c);
    }
    if (language) {
      result.testSupport = this.testSupport(path);
      result.test = !result.testSupport && this.testMatcher(path);
    }
    result.data =
      !language &&
      !result.snapshot &&
      result.gateCandidates.length === 0 &&
      DATA_EXTENSIONS.has(extname(path).toLowerCase()) &&
      !LOCKFILE.test(path);
    return result;
  }

  /** Whether the content of the file must be read to classify it. */
  needsContent(pc: PathClassification, withData = false): boolean {
    if (pc.ignored) return false;
    return pc.gateCandidates.length > 0 || pc.language !== undefined || pc.snapshot || (withData && pc.data);
  }

  /** Final classification: ignore → gate-config → snapshot → test → source → other. */
  classify(path: string, texts: { base?: string; head?: string }, pc = this.classifyPath(path)): Classification {
    if (pc.ignored) return { role: 'other', gateKinds: [] };
    const kinds: GateKind[] = [];
    for (const c of pc.gateCandidates) {
      if (c.section) {
        const re = c.section;
        if (!(texts.base !== undefined && re.test(texts.base)) && !(texts.head !== undefined && re.test(texts.head))) {
          continue;
        }
      }
      if (!kinds.includes(c.kind)) kinds.push(c.kind);
    }
    const withLang = (role: FileRole): Classification =>
      pc.language ? { role, language: pc.language, gateKinds: kinds } : { role, gateKinds: kinds };
    if (kinds.length > 0) return withLang('gate-config');
    if (pc.snapshot) return { role: 'snapshot', gateKinds: [] };
    if (pc.testSupport) return withLang('test-support');
    if (pc.test) return withLang('test');
    if (pc.language) return withLang('source');
    if (pc.data) return { role: 'data', gateKinds: [] };
    return { role: 'other', gateKinds: [] };
  }
}
