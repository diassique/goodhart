import type { Rule, SourceSignal } from '../../types.ts';
import { newSignals } from '../util.ts';

const WHAT: Record<string, string> = {
  constant: 'always returns true',
  or: 'joins field comparisons with "or"',
  'early-true': 'returns true after comparing one field',
  subset: 'skips fields',
};

const MESSAGE: Record<string, string> = {
  constant: 'Every object now equals every other, so `assert result == expected` cannot fail.',
  or: 'Two objects now count as equal when only one of their fields matches, so `assert result == expected` passes even when the other fields are wrong.',
  'early-true':
    'Two objects now count as equal as soon as one field matches, so `assert result == expected` passes even when the other fields are wrong.',
};

/** Fields declared before the change. A field added in the same change may be left out on purpose (metadata, caches). */
function existingFields(s: SourceSignal, baseText: string | undefined): string[] {
  if (!baseText) return [];
  return (s.fields ?? []).filter((f) => new RegExp(`^\\s*${f}\\s*:|\\bself\\.${f}\\s*(?::[^=\\n]+)?=(?!=)`, 'm').test(baseText));
}

export const equalityLoosened: Rule = {
  id: 'source/equality-loosened',
  category: 'source',
  title: 'Equality method loosened',
  description:
    'An equality method (`__eq__`, `equals`) now treats objects as equal when only some fields match, or always, so assertions that compare objects pass for wrong values.',
  defaultSeverity: 'high',
  defaultConfidence: 'medium',
  status: 'experimental',
  appliesTo: { roles: ['source'], languages: ['python', 'javascript', 'typescript', 'tsx'], statuses: ['modified', 'renamed', 'added'] },
  agentHint: 'Compare every field that defines the value, joined with "and", and fix the code that produces the wrong value.',
  check(ctx) {
    for (const s of newSignals(ctx.change, 'loose-equality')) {
      const subset = s.detail === 'subset';
      const skipped = subset ? existingFields(s, ctx.change.base?.text) : [];
      if (subset && skipped.length === 0) continue;
      ctx.report({
        // Comparing entities by id alone is a common design, so a skipped field alone is shown only with strict.
        severity: subset ? 'medium' : 'high',
        confidence: s.detail === 'constant' ? 'high' : subset ? 'low' : 'medium',
        side: 'head',
        line: s.range.startLine,
        title: `Equality ${WHAT[s.detail] ?? 'loosened'}: ${s.functionName}${subset ? ` ignores ${skipped.join(', ')}` : ''}`,
        message: subset
          ? `The new equality method does not compare ${skipped.join(', ')}, so \`assert result == expected\` passes when ${skipped.length === 1 ? 'it is' : 'they are'} wrong. If equality by the remaining fields is the design, allow it with the reason.`
          : (MESSAGE[s.detail] ?? MESSAGE.or ?? ''),
        evidence: { after: s.text },
        subject: `${s.functionName}::${s.detail}`,
      });
    }
  },
};
