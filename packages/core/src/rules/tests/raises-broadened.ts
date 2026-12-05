import type { Rule } from '../../types.ts';

const BROAD = new Set(['', 'Exception', 'BaseException', 'Error', 'builtins.Exception', 'error']);

function isBroad(t: string | undefined): boolean {
  return t === undefined || t.split('|').some((x) => BROAD.has(x.trim()));
}

export const raisesBroadened: Rule = {
  id: 'tests/raises-broadened',
  category: 'tests',
  title: 'Expected error broadened',
  description: 'A test that expected a specific error type or message now accepts any error.',
  defaultSeverity: 'medium',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['test'], statuses: ['modified', 'renamed'] },
  agentHint: 'Restore the specific expected error and make the code raise it.',
  check(ctx) {
    for (const pair of ctx.matchedTests()) {
      for (const p of ctx.matchedAssertions(pair)) {
        const b = p.base;
        const h = p.head;
        if (!b || !h || b.family !== 'error' || h.family !== 'error') continue;
        // Only "an error is expected" on both sides; NoError / `err != nil` / not.toThrow() expect success instead.
        if (b.kind !== 'throws' || h.kind !== 'throws' || b.negated || h.negated) continue;
        const subject = `${pair.head.id}::${b.actual ?? ''}`;
        if (!isBroad(b.errorType) && isBroad(h.errorType)) {
          ctx.report({
            confidence: 'high',
            side: 'head',
            line: h.range.startLine,
            title: `Expected error broadened: ${b.errorType} → ${h.errorType || 'any error'}`,
            message: 'The test now passes for any error, including unrelated ones. Restore the specific error type.',
            evidence: { before: b.text, after: h.text },
            subject,
          });
        } else if (b.errorMessage !== undefined && h.errorMessage === undefined && (b.errorType ?? '') === (h.errorType ?? '')) {
          ctx.report({
            confidence: 'high',
            side: 'head',
            line: h.range.startLine,
            title: `Error message check removed from ${pair.head.name}`,
            message: 'The test no longer checks which error was raised. Restore the message match.',
            evidence: { before: b.text, after: h.text },
            subject,
          });
        }
      }
    }
  },
};
