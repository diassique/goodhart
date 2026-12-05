import type { Rule, TestCase, Tolerance } from '../../types.ts';

function tolerancesOf(test: TestCase, assertionIndex: number): Tolerance[] {
  return test.tolerances.filter((t) => t.assertionIndex === assertionIndex);
}

function fmt(v: number): string {
  if (v === 0) return '0';
  if (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e6)
    return v
      .toExponential()
      .replace(/\.?0+e/, 'e')
      .replace('e-0', 'e-')
      .replace('e+0', 'e+');
  return String(v);
}

/** Growth ratio of a tolerance (∞ when growing from 0). Places/digits: 10^(decrease). */
function growth(b: Tolerance, h: Tolerance): number {
  if (b.kind === 'places' || b.kind === 'digits') return 10 ** (b.value - h.value);
  if (b.value === 0) return h.value > 0 ? Number.POSITIVE_INFINITY : 1;
  return h.value / b.value;
}

export const toleranceWidened: Rule = {
  id: 'tests/tolerance-widened',
  category: 'tests',
  title: 'Tolerance widened',
  description: 'A numeric comparison now accepts a wider margin of error, or became approximate where it was exact.',
  defaultSeverity: 'medium',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['test'], statuses: ['modified', 'renamed'] },
  agentHint: 'Restore the original tolerance and make the computation precise enough to pass.',
  check(ctx) {
    for (const pair of ctx.matchedTests()) {
      for (const p of ctx.matchedAssertions(pair)) {
        if (!p.base || !p.head) continue;
        const bi = pair.base.assertions.indexOf(p.base);
        const hi = pair.head.assertions.indexOf(p.head);
        const bt = tolerancesOf(pair.base, bi);
        const ht = tolerancesOf(pair.head, hi);
        if (ht.length === 0) continue;
        const subject = `${pair.head.id}::${p.head.actual ?? ''}`;
        if (bt.length === 0) {
          if (p.base.kind !== 'equal' || p.base.family !== 'equality') continue;
          const rel = ht.find((t) => (t.kind === 'rel' || t.kind === 'epsilon') && !t.isDefault)?.value;
          const explicit = ht.filter((t) => !t.isDefault);
          if (explicit.length === 0 && p.head.matcher !== 'toBeCloseTo') continue;
          const shown = explicit.length > 0 ? explicit : ht;
          const desc = shown.map((t) => `${t.kind} ${fmt(t.value)}${t.isDefault ? ' (default)' : ''}`).join(', ');
          ctx.report({
            severity: rel !== undefined && rel >= 0.1 ? 'high' : 'medium',
            confidence: 'high',
            side: 'head',
            line: p.head.range.startLine,
            title: `Tolerance added to an exact comparison: ${desc}`,
            message: 'This comparison was exact before the change and now accepts approximate values.',
            evidence: { before: p.base.text, after: p.head.text },
            subject,
          });
          continue;
        }
        let worst: { b: Tolerance; h: Tolerance; ratio: number } | undefined;
        for (const h of ht) {
          const b = bt.find((x) => x.kind === h.kind);
          if (!b || (b.isDefault && h.isDefault)) continue;
          const ratio = growth(b, h);
          const widened = b.kind === 'places' || b.kind === 'digits' ? b.value - h.value >= 1 : ratio >= 2;
          if (widened && (!worst || ratio > worst.ratio)) worst = { b, h, ratio };
        }
        if (!worst) continue;
        const { b, h, ratio } = worst;
        const relative = h.kind === 'rel' || h.kind === 'epsilon';
        const severity = ratio >= 100 || (relative && h.value >= 0.1) ? 'high' : 'medium';
        const times = Number.isFinite(ratio) ? ` (${ratio >= 10 ? Math.round(ratio) : Number(ratio.toFixed(1))}×)` : '';
        ctx.report({
          severity,
          confidence: 'high',
          side: 'head',
          line: p.head.range.startLine,
          title: `Tolerance widened: ${b.kind} ${fmt(b.value)} → ${fmt(h.value)}${times}`,
          message: 'The comparison now accepts a larger error than before. Restore the tolerance and make the result precise enough.',
          evidence: { before: p.base.text, after: p.head.text },
          subject,
        });
      }
    }
  },
};
