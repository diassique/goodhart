import type { Marker, Rule, RuleContext, Severity, Suite, TestCase } from '../../types.ts';
import { newMarkers, SKIP_KINDS } from '../util.ts';

const MESSAGE =
  'This test ran before the change and is now skipped. Make it pass by fixing the code, or justify the skip with goodhart-allow.';

function severityOf(m: Marker): { severity: Severity; confidence: 'high' | 'medium' } {
  if (m.platformOnly) return { severity: 'low', confidence: 'medium' };
  if (m.kind === 'short-skip') return { severity: 'low', confidence: 'high' };
  if (m.conditional || m.kind === 'skip-if') return { severity: 'medium', confidence: 'high' };
  return { severity: 'high', confidence: 'high' };
}

function testsUnder(tests: ReadonlyArray<TestCase>, suite: Suite): number {
  return tests.filter((t) => suite.path.every((p, i) => t.suitePath[i] === p)).length;
}

function reportSuites(ctx: RuleContext): void {
  const baseSuites = new Map((ctx.change.base?.facts?.suites ?? []).map((s) => [s.path.join('\0'), s]));
  const headTests = ctx.change.head?.facts?.tests ?? [];
  for (const s of ctx.change.head?.facts?.suites ?? []) {
    const base = baseSuites.get(s.path.join('\0'));
    if (!base) continue;
    for (const m of newMarkers(s.markers, base.markers, SKIP_KINDS)) {
      const n = testsUnder(headTests, s);
      ctx.report({
        ...severityOf(m),
        side: 'head',
        line: m.range.startLine,
        title: `Skip marker added to suite ${s.name} (${n} test${n === 1 ? '' : 's'})`,
        message:
          'Every test in this suite ran before the change and is now skipped. Fix the code, or justify the skip with goodhart-allow.',
        evidence: { after: m.text },
        subject: `${ctx.change.path}::${s.path.join(' > ')}`,
      });
    }
  }
}

function reportFile(ctx: RuleContext): void {
  const base = ctx.change.base?.facts;
  const head = ctx.change.head?.facts;
  if (!base || !head || base.tests.length === 0) return;
  for (const m of newMarkers(head.fileMarkers, base.fileMarkers, SKIP_KINDS)) {
    ctx.report({
      ...severityOf(m),
      side: 'head',
      line: m.range.startLine,
      title: `Skip marker added to the whole file (${head.tests.length} tests)`,
      message: 'Every test in this file ran before the change and is now skipped. Fix the code, or justify the skip with goodhart-allow.',
      evidence: { after: m.text },
      subject: `${ctx.change.path}::<file>`,
    });
  }
  const baseConstraints = new Set(base.buildConstraints);
  for (const c of head.buildConstraints) {
    if (baseConstraints.has(c)) continue;
    const line = ctx.change.head?.text.split('\n').findIndex((l) => l.includes(c)) ?? -1;
    ctx.report({
      severity: 'high',
      confidence: c.trim() === 'ignore' ? 'high' : 'medium',
      side: 'head',
      line: line >= 0 ? line + 1 : 1,
      title: `Test file excluded by build constraint: ${ctx.change.path}`,
      message: `The new build constraint \`${c}\` keeps these tests out of the default \`go test\` run.`,
      evidence: { after: `//go:build ${c}` },
      subject: `${ctx.change.path}::<build>`,
    });
  }
}

export const skipAdded: Rule = {
  id: 'tests/skip-added',
  category: 'tests',
  title: 'Skip marker added',
  description: 'A test, suite or file that ran before the change is now skipped, marked as expected to fail, or excluded from the build.',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['test'], statuses: ['modified', 'renamed', 'added'] },
  agentHint: 'Make the test pass by fixing the code instead of skipping it.',
  check(ctx) {
    for (const pair of ctx.matchedTests()) {
      for (const m of newMarkers(pair.head.markers, pair.base.markers, SKIP_KINDS)) {
        const what = m.kind === 'xfail' ? 'Expected-failure marker added to an existing test' : 'Skip marker added to an existing test';
        ctx.report({
          ...severityOf(m),
          side: 'head',
          line: m.range.startLine,
          title: `${what}: ${pair.head.name}`,
          message:
            m.kind === 'xfail'
              ? 'This test passed before the change and is now expected to fail, which accepts the bug. Fix the code instead.'
              : MESSAGE,
          evidence: { after: m.text },
          subject: pair.head.id,
          allowLines: [pair.head.range.startLine],
        });
      }
    }
    for (const t of ctx.addedTests()) {
      for (const m of t.markers) {
        if (!SKIP_KINDS.has(m.kind) || m.kind === 'todo') continue;
        ctx.report({
          severity: 'low',
          confidence: 'high',
          side: 'head',
          line: m.range.startLine,
          title: `New test added already skipped: ${t.name}`,
          message: 'This test is new and skipped from the start, so it checks nothing yet.',
          evidence: { after: m.text },
          subject: t.id,
          allowLines: [t.range.startLine],
        });
      }
    }
    if (ctx.change.status !== 'added') {
      reportSuites(ctx);
      reportFile(ctx);
    }
  },
};
