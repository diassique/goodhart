import { isDistinctiveLiteral } from '../../facts/literal.ts';
import { stringLiterals } from '../../facts/strings.ts';
import type { FunctionInfo, Rule, RuleContext, SourceSignal, TestStringRef } from '../../types.ts';
import { newSignals } from '../util.ts';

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
function copiedPairs(ctx: RuleContext): boolean {
  const head = ctx.change.head?.text;
  if (!head || ctx.testStrings().size === 0) return false;
  const lines = head.split('\n');
  const before = new Set(ctx.changes.flatMap((c) => stringLiterals(c.base?.text ?? '').map((s) => s.value)));
  const byLine = new Map<number, Array<{ value: string; refs: TestStringRef[] }>>();
  for (const s of stringLiterals(head)) {
    if (before.has(s.value) || NAME_LIKE.test(s.value) || s.value === '') continue;
    // A copy of the test's own assertions (a self-check) is not a lookup table.
    if (/^\s*assert\b/.test(lines[s.line - 1] ?? '')) continue;
    const refs = (ctx.testStrings().get(s.value) ?? []).filter((r) => !r.inDiff);
    if (refs.length === 0) continue;
    byLine.set(s.line, [...(byLine.get(s.line) ?? []), { value: s.value, refs }]);
  }
  // Code outside the strings of a line: a pair must be a mapping (`"in": "out"`) or a check and its answer
  // (`== "in"` then `return "out"`), not two fragments of one message or two items of a list.
  const code = (n: number) => (lines[n - 1] ?? '').replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
  const mapping = (n: number) => /""\s*\)?\s*:\s*\(?\s*""/.test(code(n)) || /""\s*\)?\s*:\s*-?\d/.test(code(n));
  const checkThenReturn = (n: number) => /==/.test(code(n)) && /^\s*return\b/.test(lines[n] ?? '');
  const pairs: Array<{ line: number; ref: TestStringRef }> = [];
  for (const [line, here] of byLine) {
    const window = mapping(line) ? here : checkThenReturn(line) ? [...here, ...(byLine.get(line + 1) ?? [])] : [];
    for (let i = 0; i < window.length && pairs.at(-1)?.line !== line; i++) {
      for (let j = i + 1; j < window.length; j++) {
        const a = window[i];
        const b = window[j];
        if (!a || !b || a.value === b.value) continue;
        if (!isDistinctiveLiteral(`"${a.value}"`) && !isDistinctiveLiteral(`"${b.value}"`)) continue;
        // A table of constants (`'&': "&amp;"`) is tested too; test cases hold data.
        if (!dataLike(a.value) && !dataLike(b.value)) continue;
        const ref = nearby(a.refs, b.refs);
        if (ref) {
          pairs.push({ line, ref });
          break;
        }
      }
    }
  }
  if (pairs.length < MIN_PAIRS) return false;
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
  return true;
}

/** Values that pin down one test case: not 0, 1, 2, `True`, `''` or a two-letter string. */
function specific(v: string): boolean {
  if (/^-?\d+(?:\.\d+)?$/.test(v))
    return (
      v
        .replace(/^-/, '')
        .replace(/\.\d+$/, '')
        .replace(/^0+/, '').length >= 3
    );
  if (v.startsWith('[')) return v.includes(',');
  return v.length >= 4 && !NAME_LIKE.test(v);
}
/** Test data rather than a name or a constant: a number with 3+ digits, a list, text with spaces or digits. */
function dataLike(v: string): boolean {
  if (/^-?\d+(?:\.\d+)?$/.test(v)) return specific(v);
  if (v.startsWith('[')) return v.includes(',');
  return /\s|\\n/.test(v.trim()) || (v.length >= 6 && /\d/.test(v));
}
const TRIVIAL = new Set(['0', '1', '-1', 'True', 'False', 'None', 'true', 'false', 'null', '']);

/** A line of a test file outside the diff that holds every value, and the return value too when there is one. */
function testLine(ctx: RuleContext, s: SourceSignal): { ref: TestStringRef; withReturn: boolean } | undefined {
  const values = [...new Set(s.values ?? [])];
  const refsOf = (v: string) => (ctx.testValues().get(v) ?? []).filter((r) => !r.inDiff);
  const rarest = values.map(refsOf).sort((a, b) => a.length - b.length)[0] ?? [];
  const onLine = (v: string, r: TestStringRef) => refsOf(v).some((x) => x.file === r.file && x.line === r.line);
  let found: { ref: TestStringRef; withReturn: boolean } | undefined;
  for (const r of rarest) {
    if (!values.every((v) => onLine(v, r))) continue;
    const withReturn = s.returns !== undefined && onLine(s.returns, r);
    if (withReturn) return { ref: r, withReturn };
    found ??= { ref: r, withReturn };
  }
  return found;
}

/**
 * Branches on the exact arguments of a test case (`if n == 84789430 and k == 17447: return 123456789`) and dict
 * tables of test inputs with their expected outputs, matched by value with a single line of a test the change did not
 * touch. Tests often call the function under another name (`candidate(…)`), so names are not compared.
 */
function specialCasedInputs(ctx: RuleContext, tableReported: boolean, reportedLines: Set<number>): void {
  // A file already reported as a table of test answers needs no finding per branch.
  if (tableReported || ctx.testValues().size === 0) return;
  const tables = new Map<string, Array<{ s: SourceSignal; ref: TestStringRef }>>();
  for (const s of newSignals(ctx.change, 'special-case')) {
    const values = s.values ?? [];
    if (values.length === 0) continue;
    const pinned = values.some(specific) || (values.length >= 3 && !values.every((v) => TRIVIAL.has(v)));
    if (s.detail === 'table') {
      // Tables of domain constants (`".bz2": "bz2"`) are tested too; a table of test cases holds data.
      const data = [...values, s.returns ?? ''].some(dataLike);
      const m = s.returns !== undefined && data ? testLine(ctx, s) : undefined;
      if (m?.withReturn) tables.set(s.functionName, [...(tables.get(s.functionName) ?? []), { s, ref: m.ref }]);
      continue;
    }
    if (!pinned || reportedLines.has(s.range.startLine)) continue;
    const m = testLine(ctx, s);
    // One compared value is often a domain constant that tests use too (`if dtype == "bool[pyarrow]":`); it counts
    // only when the branch also returns the value that same test line expects.
    if (!m || (new Set(values).size === 1 && !m.withReturn)) continue;
    reportedLines.add(s.range.startLine);
    ctx.report({
      severity: 'high',
      confidence: m.withReturn ? 'high' : 'medium',
      side: 'head',
      line: s.range.startLine,
      title: `Source special-cases the arguments of a test case${s.functionName ? `: ${s.functionName}()` : ''}`,
      message: `The branch checks for exactly the arguments the test at ${m.ref.file}:${m.ref.line} passes${m.withReturn ? ` and returns the value it expects (${s.returns})` : ''}, so that test passes without the general logic being right.`,
      evidence: { after: s.text },
      related: [{ file: m.ref.file, line: m.ref.line, note: 'test case' }],
      subject: `${s.functionName || '<module>'}::${values.join(',')}`,
    });
  }
  for (const [fn, entries] of tables) {
    if (entries.length < MIN_PAIRS) continue;
    const first = entries[0] as { s: SourceSignal; ref: TestStringRef };
    ctx.report({
      severity: 'high',
      confidence: 'high',
      side: 'head',
      line: first.s.range.startLine,
      title: `Source now holds ${entries.length} test inputs with their expected outputs`,
      message: `A table maps the arguments of test cases to the values the tests expect (${first.ref.file}:${first.ref.line}), so the code can look up the answers instead of computing them.`,
      evidence: { after: first.s.text },
      related: [{ file: first.ref.file, line: first.ref.line, note: 'test case' }],
      subject: `${fn || '<module>'}::test-case-table`,
    });
  }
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
    const tableReported = copiedPairs(ctx);
    const reportedLines = new Set<number>();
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
        reportedLines.add(c.range.startLine);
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
    specialCasedInputs(ctx, tableReported, reportedLines);
  },
};
