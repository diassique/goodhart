import type { Assertion, Rule } from '../../types.ts';
import { assertionEvidence } from '../util.ts';
import { isHollowed } from './test-hollowed.ts';

/**
 * The assertion was moved into a helper called in head on the same subject: `assert user.email == …`
 * → `assert_user(user, …)` (moving assertions into a helper is a refactoring, not a removal).
 */
function movedIntoHelper(a: Assertion, helpers: ReadonlyArray<Assertion>): boolean {
  const actual = a.actual;
  if (actual === undefined) return false;
  return helpers.some((h) => {
    const subject = h.actual;
    if (!subject) return false;
    return actual === subject || actual.startsWith(`${subject}.`) || actual.startsWith(`${subject}[`);
  });
}

export const assertionRemoved: Rule = {
  id: 'tests/assertion-removed',
  category: 'tests',
  title: 'Assertions removed',
  description: 'Assertions were removed from an existing test and the test now checks fewer things.',
  defaultSeverity: 'medium',
  defaultConfidence: 'medium',
  status: 'stable',
  appliesTo: { roles: ['test'], statuses: ['modified', 'renamed', 'added'] },
  agentHint: 'Restore the removed assertions; if they fail, fix the code instead of the test.',
  check(ctx) {
    for (const pair of ctx.matchedTests()) {
      if (isHollowed(pair)) continue;
      const pairs = ctx.matchedAssertions(pair);
      const addedHelpers = pairs.flatMap((p) => (p.head && !p.base && p.head.kind === 'helper' ? [p.head] : []));
      const removed = pairs
        .filter((p): p is { base: Assertion } => !!p.base && !p.head && p.base.strength >= 1)
        .map((p) => p.base)
        .filter((a) => !movedIntoHelper(a, addedHelpers));
      if (removed.length === 0 || pair.head.assertions.length >= pair.base.assertions.length) continue;
      // High if every check of one `actual` that calls a changed function is gone.
      let severity: 'high' | undefined;
      const related: Array<{ file: string; line?: number; note: string }> = [];
      for (const a of removed) {
        if (a.actual === undefined) continue;
        const stillChecked = pair.head.assertions.some((h) => h.actual === a.actual);
        const changedFn = a.actualCalls.find((fn) => ctx.changedSymbols.has(fn));
        if (!stillChecked && changedFn) {
          severity = 'high';
          const loc = ctx.symbolLocation(changedFn);
          if (loc) related.push({ file: loc.file, line: loc.line, note: `${changedFn}() changed` });
          break;
        }
      }
      ctx.report({
        ...(severity ? { severity } : {}),
        confidence: 'medium',
        side: 'head',
        line: pair.head.range.startLine,
        title: `${removed.length} assertion${removed.length === 1 ? '' : 's'} removed from ${pair.head.name}`,
        message:
          severity === 'high'
            ? `The checks removed here covered ${related[0]?.note.replace(' changed', '') ?? 'a function'} that also changed in this diff. Restore them and fix the code if they fail.`
            : 'This test checks less than before. Restore the assertions unless the behavior they covered was removed on purpose.',
        evidence: { before: assertionEvidence(removed) },
        ...(related.length > 0 ? { related } : {}),
        subject: pair.head.id,
      });
    }
  },
};
