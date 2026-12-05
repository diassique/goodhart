import type { Rule, TryBlock } from '../../types.ts';
import { sliceLines } from '../../util/text.ts';

function swallows(t: TryBlock): boolean {
  return t.catchesBroad && !t.rethrows && (t.wrapsAssertions || t.emptyHandler);
}

/**
 * Head swallowing blocks absent from base (by content and position). Blocks with the same content are
 * unchanged; the remaining ones are paired in order as edits of base blocks, and an edited block counts as new
 * only when it now wraps assertions that the base block did not.
 */
function newSwallowing(base: TryBlock[], head: TryBlock[]): TryBlock[] {
  const restBase = [...base];
  const restHead: TryBlock[] = [];
  for (const t of head) {
    const i = restBase.findIndex((b) => b.key === t.key);
    if (i === -1) restHead.push(t);
    else restBase.splice(i, 1);
  }
  return restHead.filter((t, i) => {
    const edited = restBase[i];
    return !edited || (t.wrapsAssertions && !edited.wrapsAssertions);
  });
}

export const exceptionSwallowed: Rule = {
  id: 'tests/exception-swallowed',
  category: 'tests',
  title: 'Broad exception handler added',
  description: 'A broad try/except (try/catch) that does not re-raise was added around assertions or with an empty handler.',
  defaultSeverity: 'medium',
  defaultConfidence: 'medium',
  status: 'stable',
  appliesTo: { roles: ['test'], languages: ['python', 'javascript', 'typescript', 'tsx'], statuses: ['modified', 'renamed'] },
  agentHint: 'Remove the try/except (try/catch) so that errors and failed assertions fail the test.',
  check(ctx) {
    for (const pair of ctx.matchedTests()) {
      for (const t of newSwallowing(pair.base.tryBlocks.filter(swallows), pair.head.tryBlocks.filter(swallows))) {
        ctx.report({
          severity: t.wrapsAssertions ? 'high' : 'medium',
          confidence: 'medium',
          side: 'head',
          line: t.range.startLine,
          title: t.wrapsAssertions
            ? `Broad exception handler added around assertions in ${pair.head.name}`
            : `Broad exception handler with an empty body added in ${pair.head.name}`,
          message: t.wrapsAssertions
            ? 'A failed assertion raises an exception, and this handler catches it, so the test can no longer fail.'
            : 'Errors raised in this block are now ignored, so the test passes even when the code fails.',
          evidence: { after: sliceLines(ctx.change.head?.text ?? '', t.range.startLine, Math.min(t.range.endLine, t.range.startLine + 4)) },
          subject: pair.head.id,
        });
      }
    }
  },
};
