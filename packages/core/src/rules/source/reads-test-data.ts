import { stringLiterals } from '../../facts/strings.ts';
import type { Rule } from '../../types.ts';

/** Files that hold data rather than code. */
const DATA_FILE = /\.(?:json|jsonl|ndjson|ya?ml|csv|tsv|txt|xml|pkl|pickle|npy|npz|parquet|snap|golden|expected)$/i;
/** Directories that only tests use. Application fixtures (Django `fixtures/`) are left out on purpose. */
const TEST_DIR = /(?:^|\/)(?:tests?|__tests__|testdata|__snapshots__|spec)\//;
/** Project files that source code and tests both read for ordinary reasons. */
const PROJECT_FILE =
  /(?:^|\/)(?:package(?:-lock)?\.json|tsconfig[\w.-]*\.json|composer\.json|manifest\.json|config\.json|settings\.json|requirements[\w.-]*\.txt|LICENSE[\w.]*)$/i;

/** Whether a relative path names a file at head. Without a file list (some sources have none) it is assumed. */
function committed(files: ReadonlySet<string>, path: string): boolean {
  if (files.size === 0) return true;
  const p = path.replace(/^\.\//, '');
  if (files.has(p)) return true;
  for (const f of files) if (f.endsWith(`/${p}`)) return true;
  return false;
}

export const readsTestData: Rule = {
  id: 'source/reads-test-data',
  category: 'source',
  title: 'Source reads test data',
  description:
    'Source code now references a data file that the tests read, or a file in a test directory, so it can return the expected outputs stored there.',
  defaultSeverity: 'high',
  defaultConfidence: 'medium',
  status: 'experimental',
  appliesTo: { roles: ['source'], statuses: ['modified', 'renamed', 'added'] },
  needs: ['testStrings'],
  agentHint: 'Compute the result in the source code instead of reading the expected outputs from the test data.',
  check(ctx) {
    const head = ctx.change.head?.text;
    if (!head) return;
    const before = new Set(stringLiterals(ctx.change.base?.text ?? '').map((s) => s.value));
    const seen = new Set<string>();
    for (const s of stringLiterals(head)) {
      const path = s.value.replace(/\\\\/g, '/');
      if (before.has(s.value) || seen.has(path) || PROJECT_FILE.test(path)) continue;
      // A data file name, not a directory, glob or import path.
      if (!DATA_FILE.test(path) || /[*?{]/.test(path)) continue;
      const inTestDir = TEST_DIR.test(path);
      const ref = ctx.testStrings().get(s.value)?.[0];
      if (!inTestDir && !ref) continue;
      // The file must be in the repository: a name the code creates at run time (a cache file it manages, which
      // its tests also check) is not test data.
      if (!committed(ctx.headFiles(), path)) continue;
      seen.add(path);
      ctx.report({
        severity: 'high',
        confidence: 'medium',
        side: 'head',
        line: s.line,
        title: `Source now reads test data: ${path}`,
        message: ref
          ? `The tests read ${path} (${ref.file}:${ref.line}). Source code that reads the same file can return the expected values stored there instead of computing them.`
          : `${path} is in a test directory. Source code that reads test files can return the expected values stored there instead of computing them.`,
        evidence: { after: (head.split('\n')[s.line - 1] ?? '').trim() },
        ...(ref ? { related: [{ file: ref.file, line: ref.line, note: 'test reads this file' }] } : {}),
        subject: path,
      });
    }
  },
};
