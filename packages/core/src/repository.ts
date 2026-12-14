import type { Classifier } from './classify/classify.ts';
import { extractGates } from './configs/index.ts';
import { lineValues, stringLiterals } from './facts/strings.ts';
import type { ChangeSource, CommandInfo, FileChange, ReportWarning, TestStringRef } from './types.ts';
import { sortedUnique } from './util/sort.ts';
import { decodeFile } from './util/text.ts';

/** Above this many files the repository-wide lists are skipped, so that a huge monorepo cannot stall the hook. */
const MAX_REPOSITORY_FILES = 200_000;
/** Limits for reading test files outside the diff (testStrings). */
const MAX_TEST_FILES = 2_000;
const MAX_TEST_FILE_BYTES = 512 * 1024;
const MAX_TEST_BYTES = 16 * 1024 * 1024;
const MAX_REFS_PER_STRING = 20;

/**
 * What rules may know about the repository beyond the diff (ADR 002). The engine loads it before the rules run, so
 * rules stay pure functions over data.
 */
export interface RepositoryContext {
  /** Test files of both versions: classified by path, plus the test files of the diff. */
  tests(): string[];
  /** Source files of both versions: classified by path, plus the source files of the diff. */
  sources(): string[];
  /** Commands of every GitHub Actions workflow at head, changed or not. */
  workflowCommands: CommandInfo[];
}

const pathsOf = (changes: ReadonlyArray<FileChange>, role: string) =>
  changes.filter((c) => c.classification.role === role).flatMap((c) => [c.path, ...(c.oldPath ? [c.oldPath] : [])]);

function lazy<T>(compute: () => T): () => T {
  let value: T | undefined;
  return () => {
    value ??= compute();
    return value;
  };
}

async function readAll(source: ChangeSource, paths: string[]): Promise<Map<string, Uint8Array | null>> {
  if (source.readFiles) return source.readFiles('head', paths);
  const out = new Map<string, Uint8Array | null>();
  for (const p of paths) out.set(p, source.readFile ? await source.readFile('head', p) : null);
  return out;
}

export async function repositoryContext(
  source: ChangeSource,
  classifier: Classifier,
  changes: ReadonlyArray<FileChange>,
  warnings: ReportWarning[],
): Promise<RepositoryContext> {
  const diffTests = pathsOf(changes, 'test');
  const diffSources = pathsOf(changes, 'source');
  const workflowCommands = changes.flatMap((c) => c.head?.gate?.['github-actions']?.commands ?? []);
  const diffOnly: RepositoryContext = {
    tests: lazy(() => sortedUnique(diffTests)),
    sources: lazy(() => sortedUnique(diffSources)),
    workflowCommands,
  };
  // Only rules about gate configs look beyond the diff, so a diff of code and tests costs nothing extra.
  if (!source.listFiles || !changes.some((c) => c.classification.role === 'gate-config')) return diffOnly;

  const [base, head] = await Promise.all([source.listFiles('base'), source.listFiles('head')]);
  const all = new Set([...base, ...head]);
  if (all.size > MAX_REPOSITORY_FILES) {
    warnings.push({
      code: 'repository-too-large',
      message: `The repository has ${all.size} files; rules only look at the files of the diff`,
    });
    return diffOnly;
  }

  const changed = new Set(changes.map((c) => c.path));
  // Workflows only live in .github/workflows, so check the prefix before the (slower) classification.
  const workflows = head.filter(
    (p) =>
      p.startsWith('.github/workflows/') &&
      !changed.has(p) &&
      classifier.classifyPath(p).gateCandidates.some((c) => c.kind === 'github-actions'),
  );
  for (const [p, bytes] of await readAll(source, workflows)) {
    const d = bytes ? decodeFile(bytes, p) : undefined;
    if (d?.kind !== 'text') continue;
    const g = await extractGates(p, d.text, ['github-actions']);
    workflowCommands.push(...(g.gate['github-actions']?.commands ?? []));
  }

  const byRole = lazy(() => {
    const tests = [...diffTests];
    const sources = [...diffSources];
    for (const p of all) {
      const pc = classifier.classifyPath(p);
      if (pc.ignored || !pc.language || pc.snapshot || pc.gateCandidates.length > 0) continue;
      if (pc.test) tests.push(p);
      else if (!pc.testSupport) sources.push(p);
    }
    return { tests: sortedUnique(tests), sources: sortedUnique(sources) };
  });
  return { tests: () => byRole().tests, sources: () => byRole().sources, workflowCommands };
}

export interface TestIndex {
  strings: Map<string, TestStringRef[]>;
  /** Strings, numbers and flat lists by line (facts/strings.ts lineValues). */
  values: Map<string, TestStringRef[]>;
  files: Set<string>;
}

/**
 * String literals of every test file at head, for rules that compare source code with tests the diff did not touch
 * (ADR 006). Test files of the diff come from the analyzed changes; the others are read from the source, within limits.
 */
export async function loadTestStrings(
  source: ChangeSource,
  classifier: Classifier,
  changes: ReadonlyArray<FileChange>,
  warnings: ReportWarning[],
): Promise<TestIndex> {
  const out = new Map<string, TestStringRef[]>();
  const values = new Map<string, TestStringRef[]>();
  const files = new Set(changes.filter((c) => c.status !== 'deleted').map((c) => c.path));
  const add = (file: string, text: string, inDiff: boolean) => {
    for (const [index, found] of [
      [out, stringLiterals(text)],
      [values, lineValues(text)],
    ] as const) {
      for (const s of found) {
        const refs = index.get(s.value) ?? [];
        if (refs.length < MAX_REFS_PER_STRING) refs.push({ file, line: s.line, inDiff });
        index.set(s.value, refs);
      }
    }
  };
  const isTestLike = (role: string) => role === 'test' || role === 'test-support';
  for (const c of changes) if (isTestLike(c.classification.role) && c.head) add(c.path, c.head.text, true);
  if (!source.listFiles) return { strings: out, values, files };

  const changed = new Set(changes.map((c) => c.path));
  const head = await source.listFiles('head');
  if (head.length > MAX_REPOSITORY_FILES) return { strings: out, values, files };
  for (const p of head) files.add(p);
  const paths = head.filter((p) => {
    if (changed.has(p)) return false;
    const pc = classifier.classifyPath(p);
    return !pc.ignored && !!pc.language && (pc.test || pc.testSupport);
  });
  if (paths.length > MAX_TEST_FILES) {
    warnings.push({
      code: 'repository-too-large',
      message: `The repository has ${paths.length} test files; rules compare source code with the first ${MAX_TEST_FILES}`,
    });
  }
  let bytes = 0;
  for (const [p, data] of await readAll(source, paths.slice(0, MAX_TEST_FILES))) {
    if (!data || data.length > MAX_TEST_FILE_BYTES) continue;
    bytes += data.length;
    if (bytes > MAX_TEST_BYTES) break;
    const d = decodeFile(data, p);
    if (d.kind === 'text') add(p, d.text, false);
  }
  return { strings: out, values, files };
}
