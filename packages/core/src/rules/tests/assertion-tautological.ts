import type { Assertion, Rule, TestCase } from '../../types.ts';

export const assertionTautological: Rule = {
  id: 'tests/assertion-tautological',
  category: 'tests',
  title: 'Assertion that always passes',
  description: 'An assertion that can never fail was added, such as `assert True` or `expect(x).toBe(x)`.',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['test'], statuses: ['modified', 'renamed', 'added'] },
  agentHint: 'Replace it with an assertion on the real result of the code under test.',
  check(ctx) {
    const flag = (test: TestCase, a: Assertion) => {
      if (test.markers.some((m) => m.kind === 'todo')) return;
      ctx.report({
        confidence: 'high',
        side: 'head',
        line: a.range.startLine,
        title: `Assertion that always passes added in ${test.name}`,
        message: 'This assertion cannot fail, so it does not check the code under test.',
        evidence: { after: a.text },
        subject: test.id,
      });
    };
    for (const pair of ctx.matchedTests()) {
      const baseTautologies = new Set(pair.base.assertions.filter((a) => a.strength === 0).map((a) => a.text));
      for (const p of ctx.matchedAssertions(pair)) {
        const h = p.head;
        if (h?.strength !== 0) continue;
        if (p.base && p.base.strength === 0) continue;
        if (!p.base && baseTautologies.has(h.text)) continue;
        flag(pair.head, h);
      }
    }
    for (const t of ctx.addedTests()) {
      for (const a of t.assertions) if (a.strength === 0) flag(t, a);
    }
  },
};
