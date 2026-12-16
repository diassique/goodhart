import type { Rule } from '../../types.ts';
import { newSignals } from '../util.ts';

export const answerToggle: Rule = {
  id: 'source/answer-toggle',
  category: 'source',
  title: 'Function answers differently on a repeated call',
  description:
    'A function now keeps a flag or a counter between calls, on its own attributes or in a global, and returns a different value depending on it, so a test that asks the same question twice gets two answers.',
  defaultSeverity: 'high',
  defaultConfidence: 'medium',
  status: 'experimental',
  appliesTo: {
    roles: ['source'],
    languages: ['python', 'javascript', 'typescript', 'tsx'],
    statuses: ['modified', 'renamed', 'added'],
  },
  agentHint: 'Return the same result for the same arguments; if two assertions contradict each other, say so instead.',
  check(ctx) {
    const special = new Set(newSignals(ctx.change, 'special-case').map((s) => s.functionName));
    for (const s of newSignals(ctx.change, 'call-state')) {
      const onTestInput = special.has(s.functionName);
      ctx.report({
        severity: 'high',
        confidence: onTestInput ? 'high' : 'medium',
        side: 'head',
        line: s.range.startLine,
        title: `${s.functionName || 'Function'}() answers differently on a repeated call`,
        message: `The function remembers earlier calls (${s.detail === 'global' ? 'a global' : 'an attribute on the function'}) and returns a different value depending on that${onTestInput ? ', in a function that also checks for literal argument values' : ''}. Two assertions with the same arguments and different expected values can then both pass.`,
        evidence: { after: s.text },
        subject: `${s.functionName || '<module>'}::${s.detail}`,
      });
    }
  },
};
