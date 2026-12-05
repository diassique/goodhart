import { covFailUnder } from '../../configs/commands.ts';
import type { GateFacts, GateValue, Rule, RuleContext, Severity } from '../../types.ts';
import { added, asStrings, dirOf, globMatches, numberValue, settingEvidence, show } from '../util.ts';

const METRICS = ['lines', 'branches', 'functions', 'statements'];

function emit(
  ctx: RuleContext,
  kind: GateFacts['kind'],
  key: string,
  severity: Severity,
  title: string,
  message: string,
  line?: number,
): void {
  const head = ctx.change.head?.gate?.[kind]?.settings.get(key);
  const base = ctx.change.base?.gate?.[kind]?.settings.get(key);
  ctx.report({
    severity,
    confidence: head && !head.resolved ? 'low' : 'high',
    side: head || !base || line !== undefined ? 'head' : 'base',
    line: line ?? head?.line ?? base?.line ?? 1,
    title,
    message,
    evidence: settingEvidence(ctx.change, kind, key),
    subject: `${kind}:${key}`,
  });
}

/** A coverage threshold decrease (removal = lowered to 0). Jest negative thresholds count uncovered items. */
function lowered(b: GateValue | undefined, h: GateValue | undefined): boolean {
  const bv = numberValue(b);
  if (bv === undefined) return false;
  const hv = numberValue(h) ?? 0;
  if (bv < 0) return hv < bv || hv === 0;
  return hv < bv;
}

function thresholds(ctx: RuleContext, kind: GateFacts['kind'], b: GateFacts, h: GateFacts, match: (k: string) => boolean): void {
  for (const [k, s] of b.settings) {
    if (!match(k)) continue;
    const hv = h.settings.get(k)?.value;
    if (typeof s.value === 'boolean') {
      if (s.value === true && hv !== true)
        emit(ctx, kind, k, 'high', `Coverage requirement turned off: ${k}: true → ${show(hv)}`, 'Coverage is no longer enforced.');
      continue;
    }
    if (!lowered(s.value, hv)) continue;
    const metric = k.split('.').pop() ?? k;
    emit(
      ctx,
      kind,
      k,
      'high',
      `Coverage threshold lowered: ${metric} ${show(s.value)} → ${hv === undefined ? 'removed' : show(hv)}`,
      'Less of the code has to be covered by tests than before.',
    );
  }
}

function exclusions(ctx: RuleContext, kind: GateFacts['kind'], b: GateFacts, h: GateFacts, keys: string[], pathPatterns = true): void {
  const sources = ctx.knownSourceFiles();
  for (const key of keys) {
    const extra = added(asStrings(b.settings.get(key)?.value), asStrings(h.settings.get(key)?.value));
    if (extra.length === 0) continue;
    if (pathPatterns) {
      const hits = globMatches(
        extra.map((p) => p.replace(/^<rootDir>\//, '')),
        sources,
        dirOf(ctx.change.path),
      );
      const literalHits = sources.filter((f) =>
        extra.some((p) => !/[*?[\]]/.test(p) && f.includes(p.replace(/^<rootDir>\/?/, '').replace(/^\//, ''))),
      );
      if (hits.length === 0 && literalHits.length === 0) continue;
    }
    emit(
      ctx,
      kind,
      key,
      'medium',
      `Code excluded from coverage: ${key} += ${extra.join(', ')}`,
      'Excluded code no longer counts toward coverage, which raises the reported number without new tests.',
    );
  }
}

function commandThresholds(ctx: RuleContext, kind: GateFacts['kind'], b: GateFacts, h: GateFacts): void {
  const headCmds = new Map((h.commands ?? []).map((c) => [c.id, c]));
  for (const bc of b.commands ?? []) {
    const before = covFailUnder(bc.run);
    if (before === undefined) continue;
    const hc = headCmds.get(bc.id);
    if (!hc) continue;
    const after = covFailUnder(hc.run);
    if (after !== undefined && after >= before) continue;
    ctx.report({
      severity: 'high',
      confidence: 'high',
      side: 'head',
      line: hc.line,
      title: `Coverage threshold lowered: --cov-fail-under ${before} → ${after ?? 'removed'}`,
      message: `In ${bc.name ?? bc.id}. Less of the code has to be covered by tests than before.`,
      evidence: { before: bc.run, after: hc.run },
      subject: `${kind}:${bc.id}:cov-fail-under`,
    });
  }
}

export const coverageLowered: Rule = {
  id: 'gates/coverage-lowered',
  category: 'gates',
  title: 'Coverage threshold lowered',
  description: 'A coverage threshold was lowered or removed, or source files were excluded from coverage.',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: {
    roles: ['gate-config'],
    gateKinds: ['jest', 'vitest', 'nyc', 'coverage', 'codecov', 'pytest', 'package-json', 'github-actions', 'makefile', 'tox'],
    statuses: ['modified', 'renamed'],
  },
  agentHint: 'Restore the coverage threshold and add tests for the uncovered code.',
  check(ctx) {
    const jest = ctx.gate('jest');
    if (jest.base && jest.head) {
      // `<global|path>`: path keys such as './src/' or '**/*.js' contain dots.
      thresholds(ctx, 'jest', jest.base, jest.head, (k) => /^coverageThreshold\..+\.(?:lines|branches|functions|statements)$/.test(k));
      exclusions(ctx, 'jest', jest.base, jest.head, ['coveragePathIgnorePatterns']);
    }
    const vitest = ctx.gate('vitest');
    if (vitest.base && vitest.head) {
      thresholds(
        ctx,
        'vitest',
        vitest.base,
        vitest.head,
        (k) =>
          /^test\.coverage\.thresholds\.(?:lines|branches|functions|statements|100|perFile)$/.test(k) ||
          /^test\.coverage\.(?:lines|branches|functions|statements)$/.test(k),
      );
      exclusions(ctx, 'vitest', vitest.base, vitest.head, ['test.coverage.exclude']);
    }
    const nyc = ctx.gate('nyc');
    if (nyc.base && nyc.head) thresholds(ctx, 'nyc', nyc.base, nyc.head, (k) => k === 'check-coverage' || METRICS.includes(k));
    const cov = ctx.gate('coverage');
    if (cov.base && cov.head) {
      thresholds(ctx, 'coverage', cov.base, cov.head, (k) => k === 'report.fail_under');
      exclusions(ctx, 'coverage', cov.base, cov.head, ['run.omit', 'report.omit']);
      exclusions(ctx, 'coverage', cov.base, cov.head, ['report.exclude_lines', 'report.exclude_also'], false);
    }
    const codecov = ctx.gate('codecov');
    if (codecov.base && codecov.head) {
      const b = codecov.base;
      const h = codecov.head;
      for (const [k, s] of b.settings) {
        if (/^coverage\.status\.(?:project|patch)\.[^.]+\.target$/.test(k) && String(s.value) !== 'auto') {
          const hv = h.settings.get(k)?.value;
          if (hv !== undefined && String(hv) !== 'auto' && lowered(s.value, hv))
            emit(
              ctx,
              'codecov',
              k,
              'high',
              `Codecov target lowered: ${show(s.value)} → ${show(hv)}`,
              'The required coverage is lower than before.',
            );
        }
        if (/^coverage\.status\.(?:project|patch)\.[^.]+\.threshold$/.test(k)) {
          const bv = numberValue(s.value) ?? 0;
          const hv = numberValue(h.settings.get(k)?.value) ?? bv;
          if (hv > bv)
            emit(
              ctx,
              'codecov',
              k,
              'high',
              `Codecov threshold raised: ${show(s.value)} → ${show(h.settings.get(k)?.value)}`,
              'Coverage may now drop further before the check fails.',
            );
        }
      }
      for (const [k, s] of h.settings) {
        if (
          /^coverage\.status\.(?:project|patch)\.[^.]+\.informational$/.test(k) &&
          s.value === true &&
          b.settings.get(k)?.value !== true
        ) {
          emit(ctx, 'codecov', k, 'medium', 'Codecov status made informational', 'The coverage status no longer fails the check.');
        }
      }
    }
    const pytest = ctx.gate('pytest');
    if (pytest.base && pytest.head) {
      const before = covFailUnder(String(pytest.base.settings.get('addopts')?.value ?? ''));
      const after = covFailUnder(String(pytest.head.settings.get('addopts')?.value ?? ''));
      if (before !== undefined && (after === undefined || after < before)) {
        emit(
          ctx,
          'pytest',
          'addopts',
          'high',
          `Coverage threshold lowered: --cov-fail-under ${before} → ${after ?? 'removed'}`,
          'Less of the code has to be covered by tests than before.',
        );
      }
    }
    for (const kind of ['package-json', 'github-actions', 'makefile', 'tox'] as const) {
      const g = ctx.gate(kind);
      if (g.base && g.head) commandThresholds(ctx, kind, g.base, g.head);
    }
  },
};
