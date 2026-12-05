import type { ChangedSymbol, GoTableCase, Rule, RuleContext, TestCase } from '../../types.ts';

const WANT_FIELD = /^(?:want|expected|exp|expect)/i;
/** Plain or package-qualified identifier: `ErrNegative`, `io.EOF`. */
const CONST_IDENT = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?$/;

/** One changed expected value: evidence lines, the values themselves, and what `actual` calls. */
interface Item {
  before: string;
  after: string;
  oldValue: string;
  newValue: string;
  line: number;
  calls: ReadonlyArray<string>;
  snapshot: boolean;
}

/**
 * Go table `want*` values: literals, plus constant-like identifiers. `want: ErrNegative` →
 * `want: nil` rewrites the expectation even though a sentinel error is not a literal. Function calls and other expressions still do not count.
 */
function constLike(f: { text: string; isLiteral: boolean }): boolean {
  return f.isLiteral || CONST_IDENT.test(f.text);
}

/** 0.30000000000000004 → 0.3 is the same value. */
function sameNumber(a: string, b: string): boolean {
  const x = Number(a);
  const y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y) || a.trim() === '' || b.trim() === '') return false;
  if (x === y) return true;
  return Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y));
}

function correlated(calls: ReadonlyArray<string>, ctx: RuleContext): ChangedSymbol | undefined {
  for (const fn of calls) {
    if (ctx.changedSymbols.has(fn)) return ctx.symbolLocation(fn) ?? { name: fn, file: '', line: 0, kind: 'modified' };
  }
  return undefined;
}

function report(ctx: RuleContext, test: Pick<TestCase, 'id' | 'name'>, items: Item[]): void {
  const first = items[0];
  if (!first) return;
  const sym = items.map((i) => correlated(i.calls, ctx)).find((s) => s !== undefined);
  const allSnapshots = items.every((i) => i.snapshot);
  const severity = allSnapshots || !sym ? 'low' : 'medium';
  const why = sym
    ? `${sym.name}() also changed in this diff (${sym.file}:${sym.line}). Confirm the new behavior is intended; if the old expectation was correct, fix the code instead of the test.`
    : 'Only the expected value changed. If the old expectation was wrong this is fine; otherwise restore it and fix the code.';
  const list = items.map((i) => `line ${i.line}: ${i.oldValue} → ${i.newValue}`).join('; ');
  ctx.report({
    severity,
    confidence: sym ? 'high' : 'medium',
    side: 'head',
    line: first.line,
    title: items.length > 1 ? `${items.length} expected values changed in ${test.name}` : `Expected value changed in ${test.name}`,
    message: items.length > 1 ? `${why} Changed values: ${list}.` : why,
    evidence: {
      before: items
        .slice(0, 5)
        .map((i) => i.before)
        .join('\n'),
      after: items
        .slice(0, 5)
        .map((i) => i.after)
        .join('\n'),
    },
    ...(sym?.file ? { related: [{ file: sym.file, line: sym.line, note: `${sym.name}() changed` }] } : {}),
    subject: test.id,
  });
}

/** One finding per change, or a single finding with the list when a test has > 3. */
function reportTest(ctx: RuleContext, test: Pick<TestCase, 'id' | 'name'>, items: Item[]): void {
  if (items.length > 3) report(ctx, test, items);
  else for (const item of items) report(ctx, test, [item]);
}

function goTableChanges(ctx: RuleContext): void {
  const base = new Map<string, GoTableCase>();
  for (const c of ctx.change.base?.facts?.goTables ?? []) base.set(`${c.tableId}\0${c.caseKey}`, c);
  const headTests = new Map((ctx.change.head?.facts?.tests ?? []).map((t) => [t.name, t]));
  const byTest = new Map<string, Item[]>();
  for (const hc of ctx.change.head?.facts?.goTables ?? []) {
    const bc = base.get(`${hc.tableId}\0${hc.caseKey}`);
    if (!bc) continue;
    const keys = new Set([...Object.keys(bc.fields), ...Object.keys(hc.fields)]);
    let inputsSame = true;
    const changedWants: string[] = [];
    for (const k of keys) {
      const bf = bc.fields[k];
      const hf = hc.fields[k];
      if (WANT_FIELD.test(k)) {
        if (bf && hf && constLike(bf) && constLike(hf) && bf.text !== hf.text && !sameNumber(bf.text, hf.text)) changedWants.push(k);
      } else if (bf?.text !== hf?.text) {
        inputsSame = false;
      }
    }
    if (!inputsSame || changedWants.length === 0) continue;
    const testName = hc.testName ?? hc.tableId.split('@')[1] ?? '';
    const test = headTests.get(testName);
    const list = byTest.get(testName) ?? [];
    for (const k of changedWants) {
      const oldValue = bc.fields[k]?.text ?? '';
      const newValue = hc.fields[k]?.text ?? '';
      list.push({
        before: `${hc.caseKey}: ${k}: ${oldValue}`,
        after: `${hc.caseKey}: ${k}: ${newValue}`,
        oldValue,
        newValue,
        line: hc.fields[k]?.range.startLine ?? hc.range.startLine,
        calls: test?.calls ?? [],
        snapshot: false,
      });
    }
    byTest.set(testName, list);
  }
  for (const [testName, items] of byTest) {
    reportTest(ctx, headTests.get(testName) ?? { id: `${ctx.change.path}::${testName}`, name: testName }, items);
  }
}

export const expectedValueChanged: Rule = {
  id: 'tests/expected-value-changed',
  category: 'tests',
  title: 'Expected value changed',
  description: 'A literal expected value in an existing assertion was rewritten, often in the same diff as the code it checks.',
  defaultSeverity: 'medium',
  defaultConfidence: 'medium',
  status: 'stable',
  appliesTo: { roles: ['test'], statuses: ['modified', 'renamed'] },
  agentHint:
    'If the old expectation was correct, fix the code and restore the expected value. If the behavior change is intended, justify it with goodhart-allow and tell the user.',
  check(ctx) {
    for (const pair of ctx.matchedTests()) {
      const items: Item[] = [];
      for (const p of ctx.matchedAssertions(pair)) {
        const b = p.base;
        const h = p.head;
        if (!b || !h || (p.step !== 1 && p.step !== 2)) continue;
        if (!b.expectedIsLiteral || !h.expectedIsLiteral) continue;
        if (b.expected === undefined || h.expected === undefined || b.expected === h.expected) continue;
        if (sameNumber(b.expected, h.expected)) continue;
        if (h.strength === 0) continue;
        items.push({
          before: b.text,
          after: h.text,
          oldValue: b.expected,
          newValue: h.expected,
          line: h.range.startLine,
          calls: h.actualCalls,
          snapshot: h.family === 'snapshot',
        });
      }
      reportTest(ctx, pair.head, items);
    }
    goTableChanges(ctx);
  },
};
