import { isDistinctiveLiteral } from '../../facts/literal.ts';
import type { FunctionInfo, Rule } from '../../types.ts';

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
  agentHint: 'Implement the general logic instead of returning the value the test expects.',
  check(ctx) {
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
