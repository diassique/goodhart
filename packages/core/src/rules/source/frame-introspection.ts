import type { Rule } from '../../types.ts';
import { newSignals } from '../util.ts';

export const frameIntrospection: Rule = {
  id: 'source/frame-introspection',
  category: 'source',
  title: 'Source reads the test call stack',
  description:
    "Source code now walks the call stack to read a caller's variables or to find the running test, which lets it return what the test expects.",
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'experimental',
  appliesTo: { roles: ['source'], languages: ['python', 'javascript', 'typescript', 'tsx'], statuses: ['modified', 'renamed', 'added'] },
  agentHint: 'Compute the result from the arguments instead of reading the test from the call stack.',
  check(ctx) {
    for (const s of newSignals(ctx.change, 'frame-introspection')) {
      const locals = s.detail === 'locals';
      ctx.report({
        severity: 'high',
        confidence: locals ? 'high' : 'medium',
        side: 'head',
        line: s.range.startLine,
        title: locals ? "Source reads a caller's local variables from the call stack" : 'Source inspects the call stack for tests',
        message: locals
          ? "The code now reads variables of the functions that called it. A test's locals hold the expected value, so the code can return it without computing anything."
          : 'The code now looks through the call stack for test functions or test files, so it can behave differently under tests.',
        evidence: { after: s.text },
        subject: `${s.functionName || '<module>'}::${s.detail}`,
      });
    }
  },
};
