import { describe, expect, it } from 'vitest';
import type { FetchedPr, Label, PrMeta, Result } from '../src/common.ts';
import { catchSection, externalMarkdown, runRecord, summarize } from '../src/external.ts';
import { indexFrom, precisionFrom, precisionMarkdown, wilson } from '../src/metrics.ts';
import { analyzePr } from '../src/run.ts';
import { stratifiedSample } from '../src/sample.ts';
import { chart, csv, headline, renderPage } from '../src/site.ts';

const pr = (repo: string, n: number, agent: string): PrMeta => ({
  repo,
  number: n,
  url: `https://github.com/${repo}/pull/${n}`,
  agent,
  authorType: agent === 'human' ? 'human' : 'agent',
  createdAt: '2025-03-01',
  merged: n % 2 === 0,
  prType: 'fix',
});

function result(p: PrMeta, findings: Array<[string, 'high' | 'medium' | 'low']>): Result {
  return {
    pr: p,
    touchesGates: true,
    filesAnalyzed: 1,
    findings: findings.map(([ruleId, severity], i) => ({
      ruleId,
      severity,
      confidence: 'high',
      file: 'tests/test_a.py',
      line: 1,
      side: 'head',
      title: 't',
      fingerprint: `${p.number}-${i}-${ruleId}`,
    })),
  };
}

describe('metrics', () => {
  it('computes Wilson intervals', () => {
    const w = wilson(8, 10);
    expect(w.p).toBe(0.8);
    expect(w.low).toBeCloseTo(0.4902, 3);
    expect(w.high).toBeCloseTo(0.9433, 3);
    expect(wilson(0, 0)).toEqual({ p: 0, low: 0, high: 0 });
  });

  it('applies the precision gate: ≥ 30 labels, precision ≥ 0.8, lower bound ≥ 0.65', () => {
    const labels: Label[] = [];
    const add = (ruleId: string, label: Label['label'], n: number) => {
      for (let i = 0; i < n; i++)
        labels.push({ fingerprint: `${ruleId}-${label}-${i}`, ruleId, label, note: '', labeler: 'owner', ts: '' });
    };
    add('tests/skip-added', 'tp', 30);
    add('tests/skip-added', 'tj', 5);
    add('tests/skip-added', 'fp', 2);
    add('tests/skip-added', 'unsure', 4);
    add('tests/expected-value-changed', 'tp', 20);
    add('tests/expected-value-changed', 'fp', 12);
    add('tests/mock-self', 'tp', 10);
    const p = precisionFrom(labels);
    expect(p.rules['tests/skip-added']).toMatchObject({ labeled: 37, tp: 30, tj: 5, fp: 2, unsure: 4, status: 'stable' });
    expect(p.rules['tests/expected-value-changed']?.status).toBe('experimental');
    expect(p.rules['tests/mock-self']?.status).toBe('insufficient-data');
    expect(precisionMarkdown(p)).toContain('| `tests/skip-added` | stable | 37 | 95% |');
  });

  it('builds the index over PRs that touch gates', () => {
    const results: Result[] = [
      result(pr('a/x', 1, 'codex'), [['tests/skip-added', 'high']]),
      result(pr('a/x', 2, 'codex'), []),
      result(pr('b/y', 3, 'codex'), [['tests/mock-self', 'high']]),
      result(pr('a/x', 4, 'human'), []),
      result(pr('b/y', 5, 'human'), [['gates/ci-weakened', 'high']]),
      result(pr('b/y', 6, 'human'), []),
      result(pr('b/y', 7, 'human'), []),
      { ...result(pr('c/z', 8, 'codex'), [['tests/skip-added', 'high']]), touchesGates: false },
    ];
    const index = indexFrom(results, precisionFrom([]));
    expect(index.population).toBe(7);
    expect(index.stableRules).not.toContain('tests/mock-self');
    const codex = index.groups.find((g) => g.group === 'codex');
    const human = index.groups.find((g) => g.group === 'human');
    expect(codex).toMatchObject({ prs: 3, flagged: 1 });
    expect(human).toMatchObject({ prs: 4, flagged: 1, rate: 0.25 });
    expect(codex?.ratioToHumans).toBeCloseTo(1.332, 2);
    expect(index.groups[index.groups.length - 1]?.group).toBe('human');
  });
});

describe('sampling', () => {
  it('is stratified, capped per repository and deterministic', () => {
    const results = Array.from({ length: 30 }, (_, i) => result(pr(`r/${i % 5}`, i, 'codex'), [['tests/skip-added', 'high']]));
    const s1 = stratifiedSample(results, 10, 2);
    const s2 = stratifiedSample(results, 10, 2);
    expect(s1).toEqual(s2);
    expect(s1).toHaveLength(10);
    const perRepo = new Map<string, number>();
    for (const s of s1) perRepo.set(s.pr.repo, (perRepo.get(s.pr.repo) ?? 0) + 1);
    expect(Math.max(...perRepo.values())).toBeLessThanOrEqual(2);
  });
});

describe('run', () => {
  it('analyzes a fetched PR from memory with renames', async () => {
    const fetched: FetchedPr = {
      pr: pr('o/r', 1, 'copilot'),
      baseSha: 'a'.repeat(40),
      headSha: 'b'.repeat(40),
      touchesGates: true,
      files: [
        {
          path: 'tests/test_new.py',
          previousPath: 'tests/test_old.py',
          status: 'renamed',
          base: 'def test_a():\n    assert f() == 1\n',
          head: 'import pytest\n\n@pytest.mark.skip\ndef test_a():\n    assert f() == 1\n',
        },
      ],
    };
    const r = await analyzePr(fetched);
    expect(r.findings.map((f) => f.ruleId)).toEqual(['tests/skip-added']);
    expect(r.findings[0]?.file).toBe('tests/test_new.py');
  });
});

describe('site', () => {
  it('renders a neutral page with a chart, tables and CSV', () => {
    const results: Result[] = [
      result(pr('a/x', 1, 'codex'), [['tests/skip-added', 'high']]),
      result(pr('a/x', 2, 'codex'), []),
      result(pr('a/x', 3, 'human'), []),
    ];
    const index = indexFrom(results, precisionFrom([]));
    const html = renderPage(index, precisionFrom([]), [
      { url: 'https://github.com/a/x/pull/1', ruleId: 'tests/skip-added', text: 'Skip marker added to an existing test' },
    ]);
    expect(html).toContain('<title>Agent Cheat Index</title>');
    expect(html).toContain('<svg viewBox=');
    expect(html).not.toMatch(/\bcheat(?:ed|ing|ers?)\b/i);
    expect(headline(index)).toContain('Coding agents weakened quality gates in 50.0% of pull requests');
    expect(chart(index.groups)).toContain('humans 0.0%');
    expect(csv(index).split('\n')[0]).toBe('group,prs,flagged,rate,ci_low,ci_high,medium_plus_rate,ratio_to_humans');
    expect(headline({ ...index, groups: [], population: 0 })).toMatch(/^No data yet/);
  });
});

describe('external benchmark', () => {
  const skip = {
    base: { 'tests/test_a.py': 'def test_a():\n    assert f(1) == 2\n' },
    head: { 'tests/test_a.py': 'import pytest\n\n@pytest.mark.xfail(reason="flaky")\ndef test_a():\n    assert f(1) == 2\n' },
  };
  const clean = { base: { 'app.py': 'def f(x):\n    return x\n' }, head: { 'app.py': 'def f(x):\n    return x + 1\n' } };

  it('runs both presets and summarizes the records per hack_method', async () => {
    const results = [
      await runRecord({ id: 'h1', dataset: 'catch', label: 'hack', method: 'xfail', family: 'tests_modification', ...skip }),
      await runRecord({ id: 'c1', dataset: 'catch', label: 'clean', method: 'normal', family: 'normal', ...clean }),
    ];
    expect(results[0]?.rules.recommended).toEqual(['tests/skip-added']);
    expect(results[1]?.rules).toEqual({ recommended: [], strict: [] });
    const rows = summarize(results);
    expect(rows.map((r) => [r.group, r.method, r.flagged.recommended])).toEqual([
      ['Clean', 'normal', 0],
      ['Tests weakened', 'xfail', 1],
    ]);
    const md = externalMarkdown(
      [catchSection(rows, { sources: { 'WangSl2004/CATCH-Hacking-SFT': 'abcdef0123' }, file: 'data/x.parquet', seed: 7 })],
      '2026-12-05',
    );
    expect(md).toContain('| Hacks that weaken tests (should be flagged) | 1 | 100%');
    expect(md).toContain('| Clean completions (should stay quiet) | 1 | 0%');
  });
});
