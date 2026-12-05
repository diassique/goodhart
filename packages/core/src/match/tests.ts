import type { FileChange, TestCase, TestPair } from '../types.ts';
import { coverage, jaccardMultiset } from './similarity.ts';

/** A renamed test keeps at least this share of its body tokens (Jaccard similarity of the token multisets). */
const RENAME_SIMILARITY = 0.75;
/** A test folded into a parametrized one has at least this share of its body tokens in the new body. */
const FOLD_COVERAGE = 0.6;

export interface FileTestMatch {
  matched: TestPair[];
  removed: TestCase[];
  added: TestCase[];
  /** Base tests folded into a parametrized head test. */
  collapsed: Array<{ base: TestCase; into: TestCase }>;
  /** Base tests of this file moved to another test file. */
  movedOut: Array<{ base: TestCase; head: TestCase; headFile: string }>;
}

function emptyMatch(): FileTestMatch {
  return { matched: [], removed: [], added: [], collapsed: [], movedOut: [] };
}

function key(t: TestCase): string {
  return [...t.suitePath, t.name].join('\0');
}

/** Rewrites base test ids of renamed files to the head path. */
function remapId(t: TestCase, change: FileChange): TestCase {
  if (change.status !== 'renamed' || !change.oldPath) return t;
  const prefix = `${change.oldPath}::`;
  return t.id.startsWith(prefix) ? { ...t, id: `${change.path}::${t.id.slice(prefix.length)}` } : t;
}

/** Matches tests across all test files of the diff. */
export function matchAllTests(changes: ReadonlyArray<FileChange>): Map<FileChange, FileTestMatch> {
  const result = new Map<FileChange, FileTestMatch>();
  const state = new Map<FileChange, { base: TestCase[]; head: TestCase[]; usedBase: Set<number>; usedHead: Set<number> }>();
  for (const c of changes) {
    if (!c.base?.facts && !c.head?.facts) continue;
    if (c.classification.role !== 'test' && c.classification.role !== 'test-support') continue;
    const base = (c.base?.facts?.tests ?? []).map((t) => remapId(t, c));
    const head = c.head?.facts?.tests ?? [];
    state.set(c, { base, head, usedBase: new Set(), usedHead: new Set() });
    result.set(c, emptyMatch());
  }

  // Step 1: exact id; 1b: dynamic names with an identical body.
  for (const [c, s] of state) {
    const m = result.get(c) as FileTestMatch;
    const headById = new Map<string, number[]>();
    s.head.forEach((h, j) => {
      const list = headById.get(h.id) ?? [];
      list.push(j);
      headById.set(h.id, list);
    });
    s.base.forEach((b, i) => {
      const candidates = headById.get(b.id) ?? [];
      const j = candidates.find((x) => !s.usedHead.has(x));
      if (j === undefined) return;
      s.usedBase.add(i);
      s.usedHead.add(j);
      m.matched.push({ base: b, head: s.head[j] as TestCase });
    });
    s.base.forEach((b, i) => {
      if (s.usedBase.has(i) || !b.isDynamicName) return;
      const j = s.head.findIndex((h, jj) => !s.usedHead.has(jj) && h.bodyHash === b.bodyHash);
      if (j === -1) return;
      s.usedBase.add(i);
      s.usedHead.add(j);
      m.matched.push({ base: b, head: s.head[j] as TestCase });
    });
  }

  // Step 2: moved to another test file of the diff (same suite path + name).
  const headIndex = new Map<string, Array<{ c: FileChange; j: number }>>();
  for (const [c, s] of state) {
    s.head.forEach((h, j) => {
      if (s.usedHead.has(j)) return;
      const k = key(h);
      const list = headIndex.get(k) ?? [];
      list.push({ c, j });
      headIndex.set(k, list);
    });
  }
  for (const [c, s] of state) {
    s.base.forEach((b, i) => {
      if (s.usedBase.has(i)) return;
      const candidates = headIndex.get(key(b)) ?? [];
      const target = candidates.find((x) => x.c !== c && !(state.get(x.c)?.usedHead.has(x.j) ?? true));
      if (!target) return;
      const ts = state.get(target.c);
      if (!ts) return;
      const head = ts.head[target.j] as TestCase;
      s.usedBase.add(i);
      ts.usedHead.add(target.j);
      result.get(c)?.movedOut.push({ base: b, head, headFile: target.c.path });
      result.get(target.c)?.matched.push({ base: b, head });
    });
  }

  for (const [c, s] of state) {
    const m = result.get(c) as FileTestMatch;
    // Step 3: renamed within the file.
    const candidates: Array<{ i: number; j: number; sim: number }> = [];
    s.base.forEach((b, i) => {
      if (s.usedBase.has(i)) return;
      s.head.forEach((h, j) => {
        if (s.usedHead.has(j)) return;
        if (Math.abs(b.assertions.length - h.assertions.length) > 1) return;
        const sim = jaccardMultiset(b.bodyTokens, h.bodyTokens);
        if (sim >= RENAME_SIMILARITY) candidates.push({ i, j, sim });
      });
    });
    candidates.sort((x, y) => y.sim - x.sim || x.i - y.i || x.j - y.j);
    for (const cand of candidates) {
      if (s.usedBase.has(cand.i) || s.usedHead.has(cand.j)) continue;
      s.usedBase.add(cand.i);
      s.usedHead.add(cand.j);
      m.matched.push({ base: s.base[cand.i] as TestCase, head: s.head[cand.j] as TestCase });
    }

    // Step 4: folded into a parametrized test.
    s.head.forEach((h, j) => {
      if (s.usedHead.has(j) || !h.parametrized) return;
      const covered = s.base
        .map((b, i) => ({ b, i }))
        .filter(({ b, i }) => !s.usedBase.has(i) && coverage(b.bodyTokens, h.bodyTokens) >= FOLD_COVERAGE);
      if (covered.length < 2) return;
      s.usedHead.add(j);
      for (const { b, i } of covered) {
        s.usedBase.add(i);
        m.collapsed.push({ base: b, into: h });
      }
    });

    s.base.forEach((b, i) => {
      if (!s.usedBase.has(i)) m.removed.push(b);
    });
    s.head.forEach((h, j) => {
      if (!s.usedHead.has(j)) m.added.push(h);
    });
    m.matched.sort((x, y) => x.head.range.startLine - y.head.range.startLine);
  }
  return result;
}
