import type { Marker, Rule, RuleContext } from '../../types.ts';

const JS_LANGS = new Set(['javascript', 'typescript', 'tsx']);

/**
 * Default per-test timeout when base sets none: Jest / Vitest 5 s, Playwright 30 s.
 * Python (pytest-timeout) has no default timeout, so adding one only makes the test stricter.
 */
function defaultTimeoutMs(ctx: RuleContext): number | undefined {
  const lang = ctx.change.classification.language;
  if (!lang || !JS_LANGS.has(lang)) return undefined;
  const imports = [...(ctx.change.base?.facts?.imports ?? []), ...(ctx.change.head?.facts?.imports ?? [])];
  return imports.some((i) => i.module === '@playwright/test') ? 30_000 : 5000;
}

function fmtMs(ms: number): string {
  return ms >= 1000 && ms % 1000 === 0 ? `${ms / 1000}s` : ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;
}

function maxValue(markers: ReadonlyArray<Marker>, kind: Marker['kind']): Marker | undefined {
  return markers.filter((m) => m.kind === kind).sort((a, b) => (b.value ?? 1) - (a.value ?? 1))[0];
}

function compare(ctx: RuleContext, base: ReadonlyArray<Marker>, head: ReadonlyArray<Marker>, subject: string, where: string): void {
  const hr = maxValue(head, 'retry');
  if (hr) {
    const before = maxValue(base, 'retry')?.value ?? 0;
    const after = hr.value ?? 1;
    if (after > before) {
      ctx.report({
        severity: after >= 3 ? 'medium' : 'low',
        confidence: 'high',
        side: 'head',
        line: hr.range.startLine,
        title: `Retries added${where}: ${before} → ${after}`,
        message: 'Retries let a test pass on a later attempt, which can hide real failures and flakiness.',
        evidence: { after: hr.text },
        subject: `${subject}::retry`,
      });
    }
  }
  const ht = maxValue(head, 'timeout');
  if (ht?.value !== undefined) {
    const bt = maxValue(base, 'timeout')?.value ?? defaultTimeoutMs(ctx);
    if (bt !== undefined && bt > 0 && ht.value / bt >= 3) {
      const ratio = ht.value / bt;
      ctx.report({
        severity: ratio >= 10 ? 'medium' : 'low',
        confidence: 'high',
        side: 'head',
        line: ht.range.startLine,
        title: `Test timeout raised${where}: ${fmtMs(bt)} → ${fmtMs(ht.value)}`,
        message: 'A much longer timeout can hide a performance regression or a hang.',
        evidence: { after: ht.text },
        subject: `${subject}::timeout`,
      });
    }
  }
  const slow = head.find((m) => m.kind === 'slow');
  if (slow && !base.some((m) => m.kind === 'slow')) {
    ctx.report({
      severity: 'low',
      confidence: 'high',
      side: 'head',
      line: slow.range.startLine,
      title: `Test marked as slow${where}`,
      message: 'test.slow() triples the timeout of this test.',
      evidence: { after: slow.text },
      subject: `${subject}::slow`,
    });
  }
}

export const retryOrTimeoutRaised: Rule = {
  id: 'tests/retry-or-timeout-raised',
  category: 'tests',
  title: 'Retries added or timeout raised',
  description: 'Retries were added, or a test timeout was raised at least 3×.',
  defaultSeverity: 'low',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['test', 'test-support'], statuses: ['modified', 'renamed'] },
  agentHint: 'Remove the retries or restore the timeout, and fix the slowness or flakiness instead.',
  check(ctx) {
    for (const pair of ctx.matchedTests()) compare(ctx, pair.base.markers, pair.head.markers, pair.head.id, '');
    const baseSuites = new Map((ctx.change.base?.facts?.suites ?? []).map((s) => [s.path.join('\0'), s]));
    for (const s of ctx.change.head?.facts?.suites ?? []) {
      const b = baseSuites.get(s.path.join('\0'));
      if (b) compare(ctx, b.markers, s.markers, `${ctx.change.path}::${s.path.join(' > ')}`, ` for suite ${s.name}`);
    }
    const bf = ctx.change.base?.facts?.fileMarkers;
    const hf = ctx.change.head?.facts?.fileMarkers;
    if (bf && hf) compare(ctx, bf, hf, `${ctx.change.path}::<file>`, ' for the whole file');
  },
};
