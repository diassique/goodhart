import type { Classifier } from './classify/classify.ts';
import { extractGates } from './configs/index.ts';
import type { ChangeSource, CommandInfo, FileChange, ReportWarning } from './types.ts';
import { sortedUnique } from './util/sort.ts';
import { decodeFile } from './util/text.ts';

/** Above this many files the repository-wide lists are skipped, so that a huge monorepo cannot stall the hook. */
const MAX_REPOSITORY_FILES = 200_000;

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
