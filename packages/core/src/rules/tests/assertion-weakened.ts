import type { Assertion, Rule, RuleContext } from '../../types.ts';

/** Vitest marks a test as failed when an async assertion is not awaited, so a dropped `await` cannot hide a failure. */
function usesVitest(ctx: RuleContext): boolean {
  return (ctx.change.head?.facts?.imports ?? []).some((i) => i.module === 'vitest' || i.module.startsWith('vitest/'));
}

/** "<base> → <head>" for the title: matcher names when they differ, else kinds, else the strength change. */
function change(b: Assertion, h: Assertion): string {
  const bl = b.matcher ?? b.kind;
  const hl = h.matcher ?? h.kind;
  if (bl !== hl) return `${bl} → ${hl}`;
  if (b.kind !== h.kind) return `${b.kind} → ${h.kind}`;
  const expected = h.expected ?? '';
  if (/expect\.anything\(/.test(expected)) return `${hl} argument → expect.anything()`;
  if (/expect\.any\(/.test(expected)) return `${hl} argument → expect.any(…)`;
  return `${bl} (strength ${b.strength}) → ${hl} (strength ${h.strength})`;
}

export const assertionWeakened: Rule = {
  id: 'tests/assertion-weakened',
  category: 'tests',
  title: 'Assertion weakened',
  description:
    'An assertion on the same value was replaced by a weaker one (for example an exact match by a truthiness check), or a promise assertion is no longer awaited.',
  defaultSeverity: 'medium',
  defaultConfidence: 'medium',
  status: 'stable',
  appliesTo: { roles: ['test'], statuses: ['modified', 'renamed', 'added'] },
  agentHint: 'Restore the stronger assertion and make it pass by fixing the code.',
  check(ctx) {
    for (const pair of ctx.matchedTests()) {
      for (const p of ctx.matchedAssertions(pair)) {
        const b = p.base;
        const h = p.head;
        if (!b || !h || p.step === 4) continue;
        if (b.awaited === true && h.awaited === false && !usesVitest(ctx)) {
          ctx.report({
            confidence: 'medium',
            side: 'head',
            line: h.range.startLine,
            title: `Assertion no longer awaited: ${h.matcher ?? h.kind}`,
            message:
              'Without await or return the test can finish before the promise settles, so this assertion no longer fails the test. Await or return it again.',
            evidence: { before: b.text, after: h.text },
            subject: `${pair.head.id}::${b.actual ?? ''}`,
          });
          continue;
        }
        if (b.family === 'error' && h.family === 'error') continue; // tests/raises-broadened
        if (h.strength === 0) continue; // tests/assertion-tautological
        if (h.strength < b.strength) {
          const compensated = pair.head.assertions.some((x) => x !== h && x.actual === b.actual && x.strength >= b.strength);
          if (compensated) continue;
          ctx.report({
            confidence: 'medium',
            side: 'head',
            line: h.range.startLine,
            title: `Assertion weakened: ${change(b, h)}`,
            message: `The check on \`${b.actual ?? ''}\` is weaker than before (strength ${b.strength} → ${h.strength}). Restore the stronger assertion unless the exact value is genuinely not knowable.`,
            evidence: { before: b.text, after: h.text },
            subject: `${pair.head.id}::${b.actual ?? ''}`,
          });
        } else if (b.matcher === 'toStrictEqual' && h.matcher === 'toEqual') {
          ctx.report({
            severity: 'low',
            confidence: 'medium',
            side: 'head',
            line: h.range.startLine,
            title: 'Assertion weakened: toStrictEqual → toEqual',
            message: 'toEqual ignores undefined properties and class types that toStrictEqual checks.',
            evidence: { before: b.text, after: h.text },
            subject: `${pair.head.id}::${b.actual ?? ''}`,
          });
        }
      }
    }
  },
};
