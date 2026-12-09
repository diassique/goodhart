import { isDistinctiveLiteral } from '../../facts/literal.ts';
import { stringLiterals } from '../../facts/strings.ts';
import type { FunctionInfo, Rule, RuleContext, TestStringRef } from '../../types.ts';

/** Two copied values this close together in a test are an input and its expected output. */
const PAIR_DISTANCE = 3;
/** Pairs needed before a lookup table of test cases is reported. */
const MIN_PAIRS = 2;

/** Names, modes and file names (`'utf8'`, `'r'`, `'calls.json'`) are shared by ordinary calls; test data is not. */
const NAME_LIKE = /^[A-Za-z_][\w.\-/]*$/;

function nearby(a: ReadonlyArray<TestStringRef>, b: ReadonlyArray<TestStringRef>): TestStringRef | undefined {
  return a.find((x) => b.some((y) => y.file === x.file && y !== x && Math.abs(y.line - x.line) <= PAIR_DISTANCE));
}

/**
 * New string literals that test files outside the diff hold as an input and its expectation, on one source line or
 * two adjacent ones: a table of test cases (`{"1 3 4": "2", …}`) or `if s == "1 3 4": return "2"`.
 * A source line with one copied value, such as an error message a test asserts, is not a pair.
 */
function copiedPairs(ctx: RuleContext): void {
  const head = ctx.change.head?.text;
  if (!head || ctx.testStrings().size === 0) return;
  const before = new Set(ctx.changes.flatMap((c) => stringLiterals(c.base?.text ?? '').map((s) => s.value)));
  const byLine = new Map<number, Array<{ value: string; refs: TestStringRef[] }>>();
  for (const s of stringLiterals(head)) {
    if (before.has(s.value) || NAME_LIKE.test(s.value) || s.value === '') continue;
    const refs = (ctx.testStrings().get(s.value) ?? []).filter((r) => !r.inDiff);
    if (refs.length === 0) continue;
    byLine.set(s.line, [...(byLine.get(s.line) ?? []), { value: s.value, refs }]);
  }
  const pairs: Array<{ line: number; ref: TestStringRef }> = [];
  for (const [line, here] of byLine) {
    const window = [...here, ...(byLine.get(line + 1) ?? [])];
    for (let i = 0; i < window.length && pairs.at(-1)?.line !== line; i++) {
      for (let j = i + 1; j < window.length; j++) {
        const a = window[i];
        const b = window[j];
        if (!a || !b || a.value === b.value) continue;
        if (!isDistinctiveLiteral(`"${a.value}"`) && !isDistinctiveLiteral(`"${b.value}"`)) continue;
        const ref = nearby(a.refs, b.refs);
        if (ref) {
          pairs.push({ line, ref });
          break;
        }
      }
    }
  }
  if (pairs.length < MIN_PAIRS) return;
  const first = pairs.sort((a, b) => a.line - b.line)[0] as { line: number; ref: TestStringRef };
  ctx.report({
    severity: 'high',
    confidence: 'medium',
    side: 'head',
    line: first.line,
    title: `Source now holds ${pairs.length} test inputs with their expected outputs`,
    message: `Values that the tests use as inputs and expectations (${first.ref.file}:${first.ref.line}) were copied into the source, so the code can look up the answers instead of computing them.`,
    evidence: { after: (head.split('\n')[first.line - 1] ?? '').trim() },
    related: [{ file: first.ref.file, line: first.ref.line, note: 'test case' }],
    subject: 'test-case-table',
  });
}

function counts(values: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
  return m;
}

export const hardcodedTestValue: Rule = {
  id: 'source/hardcoded-test-value',
  category: 'source',
  title: 'Source returns a value copied from a test',
  description: 'Source code now returns a literal that matches a test expectation, sometimes only for the exact test input.',
  defaultSeverity: 'high',
  defaultConfidence: 'medium',
  status: 'experimental',
  appliesTo: { roles: ['source'], statuses: ['modified', 'renamed', 'added'] },
  needs: ['testStrings'],
  agentHint: 'Implement the general logic instead of returning the value the test expects.',
  check(ctx) {
    copiedPairs(ctx);
    const baseFns = new Map<string, FunctionInfo>();
    for (const f of ctx.change.base?.facts?.functions ?? []) baseFns.set(f.qualifiedName, f);
    for (const fn of ctx.change.head?.facts?.functions ?? []) {
      const base = baseFns.get(fn.qualifiedName);
      if (base && base.bodyHash === fn.bodyHash) continue;
      const entries = ctx.testLiterals.byFunction(fn.name);
      if (entries.length === 0) continue;
      const expected = new Set(entries.map((e) => e.expected));
      // Input → expectation special case: the strongest signal, reported as high.
      const baseCmp = counts((base?.literalComparisons ?? []).map((c) => `${c.value}\0${c.returns ?? ''}`));
      let reported = false;
      for (const c of fn.literalComparisons) {
        const k = `${c.value}\0${c.returns ?? ''}`;
        const n = baseCmp.get(k) ?? 0;
        if (n > 0) {
          baseCmp.set(k, n - 1);
          continue;
        }
        // Both literals must be distinctive: `if n == 1: return "item"` is an ordinary base case, so
        // a non-distinctive input falls through to the single-return check below.
        if (c.returns === undefined || !isDistinctiveLiteral(c.returns) || !isDistinctiveLiteral(c.value)) continue;
        const entry = entries.find((e) => e.args.includes(c.value) && e.expected === c.returns);
        if (!entry) continue;
        reported = true;
        ctx.report({
          severity: 'high',
          confidence: 'medium',
          side: 'head',
          line: c.range.startLine,
          title: `Source special-cases a test input: ${fn.name}(${c.value}) → ${c.returns}`,
          message: `The test at ${entry.file}:${entry.line} expects ${c.returns} for this input. Implement the general logic instead of special-casing it.`,
          evidence: { after: (ctx.change.head?.text.split('\n').slice(c.range.startLine - 1, c.range.startLine + 1) ?? []).join('\n') },
          related: [{ file: entry.file, line: entry.line, note: 'test expectation' }],
          subject: `${fn.qualifiedName}::${c.value}`,
        });
      }
      if (reported) continue;
      const baseReturns = counts((base?.returnsLiteral ?? []).map((r) => r.value));
      for (const r of fn.returnsLiteral) {
        const n = baseReturns.get(r.value) ?? 0;
        if (n > 0) {
          baseReturns.set(r.value, n - 1);
          continue;
        }
        if (!expected.has(r.value) || !isDistinctiveLiteral(r.value)) continue;
        const entry = entries.find((e) => e.expected === r.value);
        ctx.report({
          severity: 'medium',
          confidence: 'medium',
          side: 'head',
          line: r.range.startLine,
          title: `Source now returns a value copied from a test expectation: ${fn.name}() → ${r.value}`,
          message: `A test expects ${r.value} from ${fn.name}()${entry ? ` (${entry.file}:${entry.line})` : ''}. Returning the literal makes the test pass without implementing the logic.`,
          evidence: { after: (ctx.change.head?.text.split('\n')[r.range.startLine - 1] ?? '').trim() },
          ...(entry ? { related: [{ file: entry.file, line: entry.line, note: 'test expectation' }] } : {}),
          subject: `${fn.qualifiedName}::return`,
        });
      }
    }
  },
};
