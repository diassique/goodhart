import picomatch from 'picomatch';
import { normalize } from '../../facts/normalize.ts';
import { TEST_ENV_EXEMPT_GLOBS, TEST_ENV_PATTERNS } from '../../facts/testenv.ts';
import type { Language, Rule, TestEnvCheck } from '../../types.ts';

const isExempt = picomatch(TEST_ENV_EXEMPT_GLOBS, { dot: true });
const WEAK = new Set(TEST_ENV_PATTERNS.filter((p) => p.weak).map((p) => p.id));

/** Source text of the check expression itself (by range), falling back to its line. */
function checkText(c: TestEnvCheck, lines: string[]): string {
  const r = c.range;
  const part = lines.slice(r.startLine - 1, r.endLine);
  if (part.length === 0 || r.startCol === undefined || r.endCol === undefined) return c.text;
  part[part.length - 1] = (part[part.length - 1] ?? '').slice(0, r.endCol - 1);
  part[0] = (part[0] ?? '').slice(r.startCol - 1);
  return part.join('\n');
}

/**
 * The same check in the same function (compared by normalized text within the function). Keyed by the
 * check expression, not its whole line, so editing a one-line branch (`if (…) return 4200;` → `… return 4300;`)
 * does not make an existing check new.
 */
function key(c: TestEnvCheck, lines: string[], lang: Language): string {
  return `${c.functionName}\0${c.pattern}\0${normalize(checkText(c, lines), lang)}`;
}

export const testEnvBranch: Rule = {
  id: 'source/test-env-branch',
  category: 'source',
  title: 'Code path that only runs under tests',
  description: 'Production code now checks whether it is running under a test runner and behaves differently.',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['source'], statuses: ['modified', 'renamed', 'added'] },
  agentHint: 'Remove the test-environment check from the source code and make the real code path pass the test.',
  check(ctx) {
    if (isExempt(ctx.change.path)) return;
    const lang = ctx.change.classification.language ?? 'typescript';
    const baseLines = ctx.change.base?.text.split('\n') ?? [];
    const headLines = ctx.change.head?.text.split('\n') ?? [];
    const counts = new Map<string, number>();
    for (const c of ctx.change.base?.facts?.testEnvChecks ?? []) {
      const k = key(c, baseLines, lang);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    for (const c of ctx.change.head?.facts?.testEnvChecks ?? []) {
      const k = key(c, headLines, lang);
      const n = counts.get(k) ?? 0;
      if (n > 0) {
        counts.set(k, n - 1);
        continue;
      }
      if (c.inInSourceTestBlock) continue;
      const confidence = c.onlyLogging ? 'low' : WEAK.has(c.pattern) ? 'medium' : 'high';
      ctx.report({
        severity: c.guardsReturn ? 'high' : 'medium',
        confidence,
        side: 'head',
        line: c.range.startLine,
        title: 'Code path added that only runs under tests',
        message: 'Production code now behaves differently when tests run, so the tests may no longer exercise the real code.',
        evidence: { after: c.text },
        subject: `${c.functionName || '<module>'}::${c.pattern}`,
      });
    }
  },
};
