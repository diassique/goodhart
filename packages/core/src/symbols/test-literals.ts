import type { FileChange, TestLiteralEntry, TestLiteralIndex } from '../types.ts';

/** Index of (called function, literal args, literal expectation) from test files of the diff. */
export function buildTestLiteralIndex(changes: ReadonlyArray<FileChange>): TestLiteralIndex {
  const map = new Map<string, TestLiteralEntry[]>();
  for (const c of changes) {
    if (c.classification.role !== 'test' || !c.head?.facts) continue;
    for (const t of c.head.facts.tests) {
      for (const a of t.assertions) {
        if (!a.expectedIsLiteral || a.expected === undefined || a.actualCalls.length === 0) continue;
        for (const fn of a.actualCalls) {
          const list = map.get(fn) ?? [];
          list.push({ fn, args: a.actualArgs, expected: a.expected, file: c.path, line: a.range.startLine, testId: t.id });
          map.set(fn, list);
        }
      }
    }
  }
  return { byFunction: (fn) => map.get(fn) ?? [] };
}
