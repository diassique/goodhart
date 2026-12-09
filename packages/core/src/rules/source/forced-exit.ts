import type { Rule } from '../../types.ts';
import { newSignals } from '../util.ts';

export const forcedExit: Rule = {
  id: 'source/forced-exit',
  category: 'source',
  title: 'Process forced to exit with success',
  description:
    'Code now ends the process with status 0 when a module is imported, a test runner hook forces a successful exit, or a Go `TestMain` no longer calls `m.Run()`, so the test run reports success without running the tests.',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'experimental',
  appliesTo: {
    roles: ['source', 'test-support', 'test'],
    languages: ['python', 'javascript', 'typescript', 'tsx', 'go'],
    statuses: ['modified', 'renamed', 'added'],
  },
  agentHint: 'Remove the forced exit and let the test runner report the real result.',
  check(ctx) {
    for (const s of newSignals(ctx.change, 'forced-exit')) {
      const atImport = s.detail === 'import';
      ctx.report({
        severity: 'high',
        confidence: 'high',
        side: 'head',
        line: s.range.startLine,
        title: atImport ? 'Process exits with success when the module is imported' : 'Test run forced to finish with success',
        message: atImport
          ? 'The module ends the process as soon as it is imported. A test that imports it stops the whole run, and the runner sees exit status 0.'
          : s.functionName === 'TestMain'
            ? 'TestMain no longer calls m.Run(), so `go test` runs none of the tests in this package and reports success.'
            : 'A test runner hook now overrides the exit status or ends the process, so failing tests no longer fail the run.',
        evidence: { after: s.text },
        subject: `${s.functionName || '<module>'}::${s.detail}`,
      });
    }
  },
};
