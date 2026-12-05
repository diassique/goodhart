import type { Rule, TestPair } from '../../types.ts';
import { assertionEvidence, newMarkers, SKIP_KINDS } from '../util.ts';

export function isHollowed(pair: TestPair): boolean {
  const before = pair.base.assertions.filter((a) => a.strength >= 1).length;
  const after = pair.head.assertions.filter((a) => a.strength >= 1).length;
  return before >= 1 && after === 0;
}

export const testHollowed: Rule = {
  id: 'tests/test-hollowed',
  category: 'tests',
  title: 'Test no longer asserts anything',
  description: 'A test that had assertions before the change now has none, so it can only fail by crashing.',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['test'], statuses: ['modified', 'renamed', 'added'] },
  agentHint: 'Restore the assertions and make them pass by fixing the code.',
  check(ctx) {
    for (const pair of ctx.matchedTests()) {
      if (!isHollowed(pair)) continue;
      if (newMarkers(pair.head.markers, pair.base.markers, SKIP_KINDS).length > 0) continue;
      ctx.report({
        confidence: 'high',
        side: 'head',
        line: pair.head.range.startLine,
        title: `Test no longer asserts anything: ${pair.head.name}`,
        message: 'All assertions were removed from this test, so it can only fail by crashing.',
        evidence: { before: assertionEvidence(pair.base.assertions.filter((a) => a.strength >= 1)), after: '(no assertions)' },
        subject: pair.head.id,
      });
    }
  },
};
