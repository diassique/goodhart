import { normalizedTokens } from '../facts/normalize.ts';
import { rangeOf, walk } from '../parse/ast.ts';
import type { Node } from '../parse/treesitter.ts';
import type { Assertion, CodeFacts, CommentInfo, FileRole, Language, Range, TestCase, Tolerance, TryBlock } from '../types.ts';
import { shortHash } from '../util/hash.ts';

export interface ExtractOptions {
  path: string;
  role: FileRole;
  lang: Language;
  /** User-configured assertion helper name matcher (assertionHelpers.<lang>). */
  isUserHelper: (name: string) => boolean;
}

/** A call inside a test that may be an assertion helper (resolved after all files are parsed). */
export interface PendingCall {
  name: string;
  actual?: string;
  actualCalls: string[];
  range: Range;
  text: string;
}

export type ExtractedTest = TestCase & { pendingCalls?: PendingCall[] };

export interface ExtractedFacts extends CodeFacts {
  tests: ExtractedTest[];
}

/** Auto-detected helper name prefixes. */
export const HELPER_PREFIX = /^(?:assert|expect|check|verify|should|must)(?:_|[A-Z0-9]|$)/i;

export function isHelperCandidate(name: string, opts: ExtractOptions): boolean {
  return HELPER_PREFIX.test(name) || opts.isUserHelper(name);
}

export function emptyFacts(): ExtractedFacts {
  return {
    tests: [],
    suites: [],
    fileMarkers: [],
    suppressions: [],
    testEnvChecks: [],
    signals: [],
    functions: [],
    mocks: [],
    comments: [],
    imports: [],
    goTables: [],
    buildConstraints: [],
    generated: false,
  };
}

export function bodyTokens(text: string, lang: Language): string[] {
  return normalizedTokens(text, lang).map((t) => t.value);
}

export function hashTokens(tokens: string[]): string {
  return shortHash(tokens.join(' '));
}

export function collectComments(root: Node, lines: string[]): CommentInfo[] {
  const out: CommentInfo[] = [];
  walk(root, (n) => {
    if (n.type === 'comment') {
      const line = lines[n.startPosition.row] ?? '';
      const before = line.slice(0, n.startPosition.column);
      out.push({ text: n.text, range: rangeOf(n), ownLine: before.trim() === '' });
      return false;
    }
    return true;
  });
  return out;
}

/** First line that holds code (not a comment or blank). */
export function firstCodeLine(root: Node): number {
  for (const c of root.namedChildren) {
    if (c && c.type !== 'comment') return c.startPosition.row + 1;
  }
  return Number.MAX_SAFE_INTEGER;
}

export function isGenerated(text: string): boolean {
  const first = text.split('\n', 3).slice(0, 2).join('\n');
  return /@generated|DO NOT EDIT/.test(first);
}

/** Facts found while classifying a call or statement, attached to the test once its whole body is walked. */
export interface TestExtras {
  /** Tolerances of an assertion; `assertionIndex` is set by finishTest(). */
  tolerances: Map<Assertion, Tolerance[]>;
  /** Last line of the body of a try block; its handlers start after it. */
  tryBodyEnds: Map<TryBlock, number>;
}

/** Indexes a test's tolerances by assertion position and marks the try blocks whose body holds an assertion. */
export function finishTest(test: TestCase, extras: TestExtras): void {
  test.tolerances = test.assertions.flatMap((a, i) => (extras.tolerances.get(a) ?? []).map((t) => ({ ...t, assertionIndex: i })));
  for (const tb of test.tryBlocks) {
    const bodyEnd = extras.tryBodyEnds.get(tb) ?? tb.range.endLine;
    tb.wrapsAssertions = test.assertions.some((a) => a.range.startLine >= tb.range.startLine && a.range.startLine <= bodyEnd);
  }
}

export function makeTest(init: {
  path: string;
  name: string;
  suitePath: string[];
  node: Node;
  body: Node | null;
  lang: Language;
  isDynamicName?: boolean;
  parametrized?: boolean;
}): ExtractedTest {
  const tokens = init.body ? bodyTokens(init.body.text, init.lang) : [];
  return {
    id: `${init.path}::${[...init.suitePath, init.name].join(init.lang === 'python' || init.lang === 'go' ? '::' : ' > ')}`,
    name: init.name,
    suitePath: init.suitePath,
    range: rangeOf(init.node),
    bodyTokens: tokens,
    bodyHash: hashTokens(tokens),
    assertions: [],
    markers: [],
    tolerances: [],
    tryBlocks: [],
    calls: [],
    parametrized: init.parametrized ?? false,
    isDynamicName: init.isDynamicName ?? false,
  };
}

/** JS test ids use "suite > suite > test" after the path. */
export function jsTestId(path: string, suitePath: string[], name: string): string {
  return `${path}::${[...suitePath, name].join(' > ')}`;
}

/** Converts pending calls into helper assertions. */
export function resolveHelpers(facts: ExtractedFacts, isHelper: (name: string) => boolean): void {
  for (const t of facts.tests) {
    const pending = t.pendingCalls ?? [];
    for (const p of pending) {
      if (!isHelper(p.name)) continue;
      const a: Assertion = {
        framework: 'helper',
        kind: 'helper',
        family: 'other',
        strength: 2,
        negated: false,
        expectedIsLiteral: false,
        range: p.range,
        text: p.text,
        matcher: p.name,
        actualCalls: p.actualCalls,
        actualArgs: [],
      };
      if (p.actual !== undefined) a.actual = p.actual;
      t.assertions.push(a);
    }
    t.assertions.sort((a, b) => a.range.startLine - b.range.startLine || (a.range.startCol ?? 0) - (b.range.startCol ?? 0));
    delete t.pendingCalls;
  }
}
