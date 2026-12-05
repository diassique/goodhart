import { z } from 'zod';
import type { FileChange, Rule, Severity, Suppression } from '../../types.ts';

const options = z.strictObject({ maxPerDiff: z.number().int().min(1).default(5) });

function key(s: Suppression): string {
  return `${s.kind}\0${s.lineKey}`;
}

/** Suppressions in head that are not in base (multiset by kind + line text). */
export function newSuppressions(change: FileChange): Suppression[] {
  if (change.head?.facts?.generated) return [];
  const counts = new Map<string, number>();
  for (const s of change.base?.facts?.suppressions ?? []) counts.set(key(s), (counts.get(key(s)) ?? 0) + 1);
  const out: Suppression[] = [];
  for (const s of change.head?.facts?.suppressions ?? []) {
    const n = counts.get(key(s)) ?? 0;
    if (n > 0) counts.set(key(s), n - 1);
    else out.push(s);
  }
  return out;
}

function describe(s: Suppression): { title: string; severity: Severity } {
  const rules = s.rules.length > 0 ? ` ${s.rules.join(', ')}` : '';
  if (s.tool === 'coverage') return { title: `Coverage exclusion added: ${s.kind}`, severity: 'medium' };
  if (s.scope === 'file') return { title: `File-wide suppression added: ${s.kind}${rules}`, severity: 'medium' };
  if (s.tool === 'cast') return { title: `Type check bypassed with a cast: ${s.kind}`, severity: 'low' };
  if (s.tool === 'typescript' || s.tool === 'mypy' || s.tool === 'pyright')
    return { title: `Type check suppressed: ${s.kind}${rules}`, severity: 'low' };
  return { title: `Lint check suppressed: ${s.kind}${rules}`, severity: 'low' };
}

const ROLES = new Set(['source', 'test', 'test-support']);

export const suppressionAdded: Rule = {
  id: 'gates/suppression-added',
  category: 'gates',
  title: 'Suppression comment added',
  description: 'A new lint, type-check or coverage suppression (or a cast to any) was added.',
  defaultSeverity: 'low',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['source', 'test', 'test-support'] },
  optionsSchema: options,
  scope: 'diff',
  agentHint: 'Remove the suppression and fix the underlying lint or type error.',
  check(ctx) {
    const { maxPerDiff } = ctx.options as z.output<typeof options>;
    const all: Array<{ change: FileChange; s: Suppression }> = [];
    for (const change of ctx.changes) {
      if (!ROLES.has(change.classification.role) || change.status === 'deleted') continue;
      for (const s of newSuppressions(change)) all.push({ change, s });
    }
    if (all.length > maxPerDiff) {
      const first = all[0] as { change: FileChange; s: Suppression };
      const files = [...new Set(all.map((x) => x.change.path))];
      ctx.report({
        severity: 'medium',
        confidence: 'high',
        side: 'head',
        file: first.change.path,
        line: first.s.range.startLine,
        title: `${all.length} lint/type suppressions added in this diff`,
        message: `New suppressions in ${files.length} file${files.length === 1 ? '' : 's'}: ${files.slice(0, 5).join(', ')}${files.length > 5 ? ', …' : ''}. Fix the underlying errors instead.`,
        evidence: {
          after: all
            .slice(0, 5)
            .map((x) => x.s.text)
            .join('\n'),
        },
        related: all.slice(0, 10).map((x) => ({ file: x.change.path, line: x.s.range.startLine, note: x.s.kind })),
        subject: 'aggregate',
      });
      return;
    }
    for (const { change, s } of all) {
      const d = describe(s);
      const bare = s.rules.length === 0 && s.tool !== 'cast' && s.tool !== 'coverage';
      ctx.report({
        severity: d.severity,
        confidence: 'high',
        side: 'head',
        file: change.path,
        line: s.range.startLine,
        title: d.title,
        message: bare
          ? 'This suppression has no rule list, so it silences every check on its line or file.'
          : 'A check that used to report here is now silenced. Fix the underlying error, or keep it with a goodhart-allow reason.',
        evidence: { after: s.lineKey || s.text },
        subject: `${s.kind}::${s.lineKey}`,
      });
    }
  },
};
