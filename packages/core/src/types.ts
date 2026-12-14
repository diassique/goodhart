// ---------- basic types ----------
export type Severity = 'high' | 'medium' | 'low';
export type Confidence = 'high' | 'medium' | 'low';
export type Language = 'python' | 'javascript' | 'typescript' | 'tsx' | 'go';
/** 1-based, inclusive. */
export interface Range {
  startLine: number;
  endLine: number;
  startCol?: number;
  endCol?: number;
}

export type Revision = { kind: 'commit'; sha: string } | { kind: 'index' } | { kind: 'worktree' } | { kind: 'empty' };

// ---------- change source ----------
export interface RawChange {
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  /** Head path (base path for deleted files). */
  path: string;
  /** For renamed files. */
  oldPath?: string;
  /** 0..100 for renamed files. */
  similarity?: number;
  baseOid?: string;
  headOid?: string;
}

export interface ChangeSource {
  readonly base: Revision;
  readonly head: Revision;
  listChanges(): Promise<RawChange[]>;
  read(side: 'base' | 'head', change: RawChange): Promise<Uint8Array | null>;
  /** Changed line numbers on each side. */
  changedLines(change: RawChange): Promise<{ base: number[]; head: number[] }>;
  /** Commit messages in the range, for Goodhart-Allow trailers (empty for worktree-only changes). */
  commitMessages(): Promise<string[]>;
  describe(): { base: string; head: string; mode: 'worktree' | 'index' | 'range'; mergeBase?: string };
  /** Reads any path at one side, changed or not (used for the config file). See ADR-002. */
  readFile?(side: 'base' | 'head', path: string): Promise<Uint8Array | null>;
  /** Reads several paths of one side at once; sources without it are read with readFile. */
  readFiles?(side: 'base' | 'head', paths: string[]): Promise<Map<string, Uint8Array | null>>;
  /** Every file path at one side, changed or not: the repository-wide context of rules. See ADR-002. */
  listFiles?(side: 'base' | 'head'): Promise<string[]>;
  /** Non-fatal problems found while listing changes (e.g. conflicts, shallow clone). */
  warnings?(): ReportWarning[];
}

// ---------- classification ----------
/** `data`: JSON, YAML or CSV files that are not configs, read only when an enabled rule applies to them. */
export type FileRole = 'test' | 'test-support' | 'source' | 'gate-config' | 'snapshot' | 'data' | 'other';
export type GateKind =
  | 'tsconfig'
  | 'eslint'
  | 'biome'
  | 'ruff'
  | 'flake8'
  | 'mypy'
  | 'pyright'
  | 'pylint'
  | 'pytest'
  | 'coverage'
  | 'jest'
  | 'vitest'
  | 'nyc'
  | 'codecov'
  | 'golangci'
  | 'github-actions'
  | 'pre-commit'
  | 'husky'
  | 'lefthook'
  | 'package-json'
  | 'makefile'
  | 'tox'
  | 'claude-settings'
  | 'goodhart';
export interface Classification {
  role: FileRole;
  language?: Language;
  gateKinds: GateKind[];
}

// ---------- file versions and facts ----------
export interface FileVersion {
  path: string;
  /** UTF-8, CRLF → LF. */
  text: string;
  facts?: CodeFacts;
  gate?: Partial<Record<GateKind, GateFacts>>;
  /** Share of ERROR/MISSING nodes (0 = no errors). */
  parseErrorRatio: number;
}
export interface FileChange extends RawChange {
  classification: Classification;
  base?: FileVersion;
  head?: FileVersion;
  changedLines: { base: number[]; head: number[] };
}

export interface CodeFacts {
  tests: TestCase[];
  suites: Suite[];
  /** pytestmark, //go:build, describe.skip on the whole file. */
  fileMarkers: Marker[];
  suppressions: Suppression[];
  /** Only for role=source. */
  testEnvChecks: TestEnvCheck[];
  /** Constructs that let code pass tests without working: role=source, and test-support for forced exits. */
  signals: SourceSignal[];
  functions: FunctionInfo[];
  mocks: MockTarget[];
  comments: CommentInfo[];
  imports: ImportInfo[];
  goTables: GoTableCase[];
  /** Go: //go:build … */
  buildConstraints: string[];
  /** First line contains @generated / DO NOT EDIT. */
  generated: boolean;
}

export interface TestCase {
  /** "tests/test_parser.py::TestParse::test_iso_week" (see match/tests.ts). */
  id: string;
  name: string;
  suitePath: string[];
  range: Range;
  bodyTokens: string[];
  bodyHash: string;
  assertions: Assertion[];
  markers: Marker[];
  tolerances: Tolerance[];
  tryBlocks: TryBlock[];
  calls: string[];
  parametrized: boolean;
  isDynamicName: boolean;
}
export interface Suite {
  name: string;
  path: string[];
  range: Range;
  markers: Marker[];
}

export type Strength = 0 | 1 | 2 | 3;
export type AssertionFramework =
  | 'pytest'
  | 'unittest'
  | 'mock'
  | 'numpy'
  | 'jest'
  | 'vitest'
  | 'chai'
  | 'node-assert'
  | 'playwright'
  | 'go-testing'
  | 'testify'
  | 'helper';
export type AssertionFamily = 'equality' | 'error' | 'collection' | 'compare' | 'type' | 'call' | 'presence' | 'snapshot' | 'other';
export interface Assertion {
  framework: AssertionFramework;
  /** Normalized kind: equal, not-equal, identity, throws, contains, length, compare, type, regex, partial,
   * snapshot, called-with, called-times, called, truthy, falsy, defined, not-null, tautology, fail, helper. */
  kind: string;
  family: AssertionFamily;
  strength: Strength;
  negated: boolean;
  actual?: string;
  expected?: string;
  expectedIsLiteral: boolean;
  /** For throws/raises: "ValueError", "TypeError", "" (any). */
  errorType?: string;
  /** For throws/raises: a message matcher is present (match=, toThrow("msg")). */
  errorMessage?: string;
  /** Raw matcher / method name, e.g. "toStrictEqual", "assertEqual". */
  matcher?: string;
  range: Range;
  /** Source text for evidence, ≤ 300 characters. */
  text: string;
  /** Function names called inside `actual` (last segment). */
  actualCalls: string[];
  /** Literal arguments passed to the call in `actual` (normalized). */
  actualArgs: string[];
  /**
   * Only for assertions that return a promise (`.resolves`, `.rejects`, chai-as-promised `eventually`): whether the
   * test awaits or returns it. A dropped promise cannot fail the test in Jest or Mocha.
   */
  awaited?: boolean;
}
export type MarkerKind =
  | 'skip'
  | 'skip-if'
  | 'xfail'
  | 'todo'
  | 'fixme'
  | 'only'
  | 'short-skip'
  | 'build-excluded'
  | 'timeout'
  | 'retry'
  | 'slow';
export interface Marker {
  kind: MarkerKind;
  scope: 'test' | 'suite' | 'file';
  /** Timeout in ms, number of retries. */
  value?: number;
  /** skipif / test.skip(cond) / if testing.Short(). */
  conditional: boolean;
  /** Condition only checks the platform (sys.platform, process.platform, runtime.GOOS). */
  platformOnly?: boolean;
  range: Range;
  text: string;
}
export interface Tolerance {
  kind: 'rel' | 'abs' | 'places' | 'digits' | 'delta' | 'epsilon';
  value: number;
  assertionIndex: number;
  range: Range;
  /** True when the value comes from the tool default (parameter not given). */
  isDefault?: boolean;
}
export interface TryBlock {
  range: Range;
  catchesBroad: boolean;
  rethrows: boolean;
  emptyHandler: boolean;
  wrapsAssertions: boolean;
  /** Normalized text of the whole try statement (to tell new blocks from moved ones). */
  key: string;
}
export type SuppressionTool =
  | 'eslint'
  | 'typescript'
  | 'biome'
  | 'mypy'
  | 'pyright'
  | 'ruff'
  | 'flake8'
  | 'pylint'
  | 'coverage'
  | 'golangci'
  | 'gosec'
  | 'staticcheck'
  | 'deno'
  | 'cast';
export interface Suppression {
  kind: string;
  tool: SuppressionTool;
  scope: 'line' | 'next-line' | 'block' | 'file';
  rules: string[];
  range: Range;
  text: string;
  /** Normalized text of the line holding the suppression (to ignore moved lines). */
  lineKey: string;
}
export interface TestEnvCheck {
  pattern: string;
  range: Range;
  text: string;
  inInSourceTestBlock: boolean;
  /** Enclosing function name ("" at module level). */
  functionName: string;
  /** The check guards an if/ternary whose branch returns. */
  guardsReturn: boolean;
  /** The guarded branch only logs. */
  onlyLogging: boolean;
}
export type SourceSignalKind = 'frame-introspection' | 'forced-exit' | 'loose-equality' | 'special-case' | 'call-state';
export interface SourceSignal {
  kind: SourceSignalKind;
  range: Range;
  text: string;
  /** Enclosing function name ("" at module level). */
  functionName: string;
  /**
   * frame-introspection: `locals` (reads a caller's variables) or `test-name` (looks for test functions or files).
   * forced-exit: `import` (runs when the module is imported) or `session` (a test runner hook forces success).
   * loose-equality: `or` (fields joined with or), `early-true` (true after one field), `constant` (always true) or
   * `subset` (some declared fields never compared).
   * special-case: `branch` (`if n == 7 and k == 6:`) or `table` (a dict of literal keys and values).
   * call-state: `function-attribute` (`f.calls += 1`) or `global` (`global _calls`), read by a branch that returns.
   * forced-exit also has `special-input`: an exit inside a branch on literal parameter values.
   */
  detail: string;
  /** loose-equality `subset`: the declared fields the method does not compare. */
  fields?: string[];
  /** special-case: the literals the parameters are compared with, normalized (facts/strings.ts normalizeValue). */
  values?: string[];
  /** special-case: the literal the branch returns, normalized. */
  returns?: string;
}
export interface FunctionInfo {
  name: string;
  qualifiedName: string;
  range: Range;
  returnsLiteral: Array<{ value: string; range: Range }>;
  literalComparisons: Array<{ param: string; value: string; range: Range; returns?: string }>;
  /** Normalized body hash, to detect body changes. */
  bodyHash: string;
  /** Contains at least one assertion (for helper auto-detection). */
  hasAssertions: boolean;
}
export interface MockTarget {
  module: string;
  symbol?: string;
  range: Range;
  text: string;
  /** Test id containing the mock, if inside a test. */
  testId?: string;
}
export interface CommentInfo {
  text: string;
  range: Range;
  /** The comment is the only thing on its line(s). */
  ownLine: boolean;
}
export interface ImportInfo {
  module: string;
  names: string[];
  range: Range;
}
export interface GoTableCase {
  tableId: string;
  caseKey: string;
  fields: Record<string, { text: string; isLiteral: boolean; range: Range }>;
  range: Range;
  testName?: string;
}

// ---------- gate configs ----------
export type GateValue = string | number | boolean | null | GateValue[] | { [k: string]: GateValue };
export interface GateSetting {
  value: GateValue;
  line: number;
  resolved: boolean;
}
export interface GateFacts {
  kind: GateKind;
  /** Flat keys. */
  settings: Map<string, GateSetting>;
  /** For CI, scripts, Makefile, tox, hooks. */
  commands?: CommandInfo[];
  /** Keys whose values could not be computed statically. */
  unresolved: string[];
}
export type CommandPurpose = 'test' | 'lint' | 'typecheck' | 'coverage' | 'build' | 'other';
export interface CommandInfo {
  /** "jobs.test.steps[2]" | "scripts.test" | "make:test". */
  id: string;
  name?: string;
  run: string;
  purpose: CommandPurpose[];
  continueOnError?: boolean;
  /** `if:` */
  condition?: string;
  line: number;
  /** GitHub Actions: the step's `uses:`. */
  uses?: string;
  /** GitHub Actions: the step's `with:` inputs. */
  with?: Record<string, string>;
  /** Grouping key (job id for steps, hook repo for pre-commit). */
  group?: string;
}

// ---------- rules and findings ----------
export type RuleCategory = 'tests' | 'source' | 'gates';

/** Structural type of a rule options schema (a zod schema satisfies it; kept zod-free for the public API). */
export interface OptionsSchema {
  safeParse(
    value: unknown,
  ):
    | { success: true; data: unknown }
    | { success: false; error: { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string; code?: string }> } };
}
interface RuleInfo {
  /** "tests/skip-added" */
  id: string;
  category: RuleCategory;
  /** "Skip marker added" */
  title: string;
  /** 1–2 sentences. */
  description: string;
  defaultSeverity: Severity;
  defaultConfidence: Confidence;
  status: 'stable' | 'experimental';
  appliesTo: {
    roles: FileRole[];
    languages?: Language[];
    gateKinds?: GateKind[];
    statuses?: RawChange['status'][];
  };
  optionsSchema?: OptionsSchema;
  /** Advice for coding agents (agent format). */
  agentHint: string;
  /** Can be justified with a goodhart-allow comment. */
  allowableByComment?: boolean;
  /** Repository-wide data the engine loads only when this rule is enabled (ADR 006). */
  needs?: Array<'testStrings'>;
}

/** A rule that runs once for every changed file it applies to. */
export interface FileRule extends RuleInfo {
  scope?: 'file';
  check(ctx: RuleContext): void;
}

/** A rule that runs once per diff and looks at the changed files itself (aggregates, cross-file checks). */
export interface DiffRule extends RuleInfo {
  scope: 'diff';
  check(ctx: DiffRuleContext): void;
}

export type Rule = FileRule | DiffRule;

export interface TestPair {
  base: TestCase;
  head: TestCase;
}
export interface AssertionPair {
  base?: Assertion;
  head?: Assertion;
  /** Matching step (1–4, see match/assertions.ts). */
  step?: 1 | 2 | 3 | 4;
}

export interface TestLiteralEntry {
  fn: string;
  args: string[];
  expected: string;
  file: string;
  line: number;
  testId: string;
}
export interface TestLiteralIndex {
  /** Entries keyed by called function name. */
  byFunction(fn: string): ReadonlyArray<TestLiteralEntry>;
}

export interface TestStringRef {
  file: string;
  line: number;
  /** The test file is part of the diff. */
  inDiff: boolean;
}

export interface ChangedSymbol {
  name: string;
  file: string;
  line: number;
  kind: 'modified' | 'added' | 'removed';
}

export interface RuleContext {
  readonly change: FileChange;
  readonly changes: ReadonlyArray<FileChange>;
  /** Names of functions changed in source files. */
  readonly changedSymbols: ReadonlySet<string>;
  readonly testLiterals: TestLiteralIndex;
  readonly options: unknown;
  /** Metadata of all registered rules (for gates/goodhart-tampered defaults). */
  readonly rules: ReadonlyArray<Pick<Rule, 'id' | 'defaultSeverity' | 'status'>>;
  symbolLocation(name: string): ChangedSymbol | undefined;
  matchedTests(): ReadonlyArray<TestPair>;
  removedTests(): ReadonlyArray<TestCase>;
  addedTests(): ReadonlyArray<TestCase>;
  /** Base tests folded into a parametrized head test. */
  collapsedTests(): ReadonlyArray<TestCase>;
  /** Base tests moved to another test file in the diff. */
  movedTests(): ReadonlyArray<{ base: TestCase; head: TestCase; headFile: string }>;
  matchedAssertions(pair: TestPair): ReadonlyArray<AssertionPair>;
  gate(kind: GateKind): { base?: GateFacts; head?: GateFacts };
  /** Test files of the repository in base or head (by path), and the test files of the diff. */
  knownTestFiles(): ReadonlyArray<string>;
  /** Source files of the repository in base or head (by path), and the source files of the diff. */
  knownSourceFiles(): ReadonlyArray<string>;
  /** Commands of every GitHub Actions workflow at head, changed or not. */
  workflowCommands(): ReadonlyArray<CommandInfo>;
  /** Where each string literal occurs in the test files at head; empty unless the rule `needs` them. */
  testStrings(): ReadonlyMap<string, ReadonlyArray<TestStringRef>>;
  /** Where each literal value (string, number, flat list) occurs in the test files at head, loaded with `testStrings`. */
  testValues(): ReadonlyMap<string, ReadonlyArray<TestStringRef>>;
  /** Every file path at head, loaded with `testStrings`; empty unless the rule `needs` them. */
  headFiles(): ReadonlySet<string>;
  report(f: FindingInput): void;
}

export interface DiffRuleContext {
  readonly changes: ReadonlyArray<FileChange>;
  readonly options: unknown;
  /** Metadata of all registered rules (for gates/goodhart-tampered defaults). */
  readonly rules: ReadonlyArray<Pick<Rule, 'id' | 'defaultSeverity' | 'status'>>;
  /** A diff-wide finding names the file it points at. */
  report(f: FindingInput & { file: string }): void;
}

export interface FindingInput {
  severity?: Severity;
  confidence: Confidence;
  side: 'head' | 'base';
  line?: number;
  endLine?: number;
  title: string;
  message?: string;
  /** ≤ 5 lines each. */
  evidence?: { before?: string; after?: string };
  related?: Array<{ file: string; line?: number; note: string }>;
  /** Test name or config key — part of the fingerprint. */
  subject?: string;
  /** Extra lines where an allow comment is accepted (e.g. the start of a decorated test). */
  allowLines?: number[];
  /** Test name used when matching allow comments that name a test (tests/test-deleted). */
  allowName?: string;
}

// ---------- report ----------
export interface Finding {
  ruleId: string;
  category: RuleCategory;
  severity: Severity;
  confidence: Confidence;
  /** POSIX path from the repo root; the base path for deleted files. */
  file: string;
  side: 'head' | 'base';
  line?: number;
  endLine?: number;
  title: string;
  message?: string;
  evidence?: { before?: string; after?: string };
  related?: Array<{ file: string; line?: number; note: string }>;
  subject?: string;
  fingerprint: string;
  docsUrl: string;
  allowed?: { reason: string; source: 'comment' | 'config' | 'trailer'; location?: string };
  allowRejected?: string;
}

export interface ReportWarning {
  code: string;
  message: string;
  file?: string;
}

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface Report {
  schemaVersion: 1;
  tool: { name: 'goodhart'; version: string };
  range: { base: string; head: string; mode: 'worktree' | 'index' | 'range'; mergeBase?: string };
  config: {
    path?: string;
    preset: string;
    failOn: Severity | 'none';
    minConfidence: Confidence;
    source: 'head' | 'base';
  };
  summary: {
    grade: Grade;
    score: number;
    counts: { high: number; medium: number; low: number };
    allowed: number;
    allowsAdded: number;
    filesChanged: number;
    filesAnalyzed: number;
    filesSkipped: number;
    durationMs: number;
    failed: boolean;
  };
  findings: Finding[];
  allowedFindings: Finding[];
  hiddenCount: number;
  warnings: ReportWarning[];
  truncated?: boolean;
}

export type ReportFormat = 'pretty' | 'json' | 'sarif' | 'markdown' | 'github' | 'agent';
