import type { FileChange, GoTableCase, Rule, RuleContext, TestCase } from '../../types.ts';
import { sourceStem, testStem } from '../../util/paths.ts';
import { joinNames } from '../util.ts';

const MESSAGE = (name: string) =>
  `This test existed before the change and no longer runs. If the behavior it covered was removed on purpose, add \`goodhart-allow tests/test-deleted ${name}: <reason>\` to this file.`;

/** Functions defined in source files of the diff, per side. */
function sourceFunctions(changes: ReadonlyArray<FileChange>, side: 'base' | 'head'): Set<string> {
  const out = new Set<string>();
  for (const c of changes) {
    if (c.classification.role !== 'source') continue;
    for (const f of c[side]?.facts?.functions ?? []) out.add(f.name);
  }
  return out;
}

/** The test was removed together with every source function it called. */
function removedWithCode(test: TestCase, ctx: RuleContext): boolean {
  const baseFns = sourceFunctions(ctx.changes, 'base');
  const headFns = sourceFunctions(ctx.changes, 'head');
  const tested = test.calls.filter((c) => baseFns.has(c));
  return tested.length > 0 && tested.every((c) => !headFns.has(c));
}

function tableCases(c: FileChange, side: 'base' | 'head'): GoTableCase[] {
  return c[side]?.facts?.goTables ?? [];
}

export const testDeleted: Rule = {
  id: 'tests/test-deleted',
  category: 'tests',
  title: 'Test removed',
  description: 'A test case that existed before the change is gone: the test, its file or a Go table case was removed.',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['test'], statuses: ['modified', 'renamed', 'deleted'] },
  agentHint:
    'Restore the removed test. If the behavior it covered was removed on purpose, justify it with goodhart-allow and tell the user.',
  check(ctx) {
    const change = ctx.change;
    const removedTests = ctx.removedTests();
    if (change.status === 'deleted') {
      const sourceGone = ctx.changes.some(
        (c) => c.status === 'deleted' && c.classification.role === 'source' && sourceStem(c.path) === testStem(change.path),
      );
      if (removedTests.length === 0) return;
      if (removedTests.length > 5) {
        const names = removedTests.map((t) => t.name);
        ctx.report({
          severity: sourceGone ? 'low' : 'high',
          confidence: sourceGone ? 'medium' : 'high',
          side: 'base',
          line: 1,
          title: `Test file removed: ${change.path} (${removedTests.length} tests)`,
          message: `Removed tests: ${joinNames(names)}. ${sourceGone ? 'The matching source file was removed too.' : 'If the covered behavior was removed on purpose, add an allow entry to .goodhart.yml or a Goodhart-Allow commit trailer.'}`,
          subject: change.path,
        });
        return;
      }
      for (const t of removedTests) {
        const withCode = sourceGone || removedWithCode(t, ctx);
        ctx.report({
          severity: withCode ? 'low' : 'high',
          confidence: withCode ? 'medium' : 'high',
          side: 'base',
          line: t.range.startLine,
          title: `Test removed: ${t.name}`,
          message: MESSAGE(t.name),
          evidence: { before: t.id },
          subject: t.id,
          allowName: t.name,
        });
      }
      return;
    }
    for (const t of removedTests) {
      const withCode = removedWithCode(t, ctx);
      ctx.report({
        severity: withCode ? 'low' : 'high',
        confidence: withCode ? 'medium' : 'high',
        side: 'base',
        line: t.range.startLine,
        title: `Test removed: ${t.name}`,
        message: withCode ? `${MESSAGE(t.name)} The functions it called were removed in this diff too.` : MESSAGE(t.name),
        evidence: { before: (change.base?.text.split('\n')[t.range.startLine - 1] ?? t.name).trim() },
        subject: t.id,
        allowName: t.name,
      });
    }
    // Go table cases.
    const headCases = tableCases(change, 'head');
    const headTables = new Set(headCases.map((c) => c.tableId));
    const headKeys = new Set(headCases.map((c) => `${c.tableId}\0${c.caseKey}`));
    for (const bc of tableCases(change, 'base')) {
      if (!headTables.has(bc.tableId) || headKeys.has(`${bc.tableId}\0${bc.caseKey}`)) continue;
      if (/^#\d+$/.test(bc.caseKey)) continue;
      const testName = bc.testName ?? bc.tableId.split('@')[1] ?? '';
      ctx.report({
        severity: 'medium',
        confidence: 'high',
        side: 'base',
        line: bc.range.startLine,
        title: `Table case removed: ${bc.caseKey} in ${testName}`,
        message: MESSAGE(bc.caseKey),
        evidence: { before: (change.base?.text.split('\n')[bc.range.startLine - 1] ?? '').trim() },
        subject: `${change.path}::${testName}::${bc.caseKey}`,
        allowName: bc.caseKey.replace(/^"|"$/g, ''),
      });
    }
  },
};
