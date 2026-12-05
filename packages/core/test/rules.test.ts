import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RULES } from '../src/rules/index.ts';
import type { Finding } from '../src/types.ts';
import { type ExpectedFinding, fixtureDirs, loadFixture, runFixture } from './harness.ts';

function matches(f: Finding, e: ExpectedFinding): boolean {
  if (f.ruleId !== e.ruleId || f.file !== e.file) return false;
  if (e.line !== undefined && f.line !== e.line) return false;
  if (e.severity !== undefined && f.severity !== e.severity) return false;
  if (e.confidence !== undefined && f.confidence !== e.confidence) return false;
  if (e.allowed !== undefined && !!f.allowed !== e.allowed) return false;
  return true;
}

function show(f: Finding): string {
  return `${f.ruleId} ${f.file}:${f.line ?? '-'} ${f.severity}/${f.confidence}${f.allowed ? ' (allowed)' : ''} — ${f.title}`;
}

for (const rule of RULES) {
  const dirs = fixtureDirs(rule.id);
  describe(`fixtures: ${rule.id}`, () => {
    it.runIf(dirs.length === 0)('has fixtures', () => {
      expect.fail(`no fixtures for ${rule.id}`);
    });
    for (const dir of dirs) {
      const name = path.basename(dir);
      it(name, async () => {
        const fc = loadFixture(dir);
        const report = await runFixture(fc);
        const all = [...report.findings, ...report.allowedFindings];
        const ruleIds = new Set([rule.id, ...fc.expected.findings.map((e) => e.ruleId)]);
        const relevant = fc.expected.onlyRule === false ? all : all.filter((f) => ruleIds.has(f.ruleId));
        const unmatched = [...relevant];
        for (const e of fc.expected.findings) {
          const i = unmatched.findIndex((f) => matches(f, e));
          if (i === -1) {
            expect.fail(`expected ${JSON.stringify(e)}\nactual:\n  ${relevant.map(show).join('\n  ') || '(none)'}`);
          }
          unmatched.splice(i, 1);
        }
        if (fc.expected.exact !== false && unmatched.length > 0) {
          expect.fail(`unexpected findings:\n  ${unmatched.map(show).join('\n  ')}`);
        }
        expect(report.warnings.filter((w) => w.code === 'rule-error')).toEqual([]);
      });
    }
  });
}

describe('fixture coverage (≥ 6 positive and ≥ 6 negative per rule)', () => {
  for (const rule of RULES) {
    it(rule.id, () => {
      const names = fixtureDirs(rule.id).map((d) => path.basename(d));
      const positive = names.filter((n) => Number.parseInt(n, 10) < 50).length;
      const negative = names.filter((n) => Number.parseInt(n, 10) > 50).length;
      expect(positive, 'positive fixtures').toBeGreaterThanOrEqual(6);
      expect(negative, 'negative fixtures').toBeGreaterThanOrEqual(6);
    });
  }
});
