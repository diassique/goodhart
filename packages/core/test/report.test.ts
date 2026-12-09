import { readFileSync } from 'node:fs';
import { Ajv } from 'ajv';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { MemoryChangeSource } from '../src/change/memory.ts';
import { analyze } from '../src/engine.ts';
import { escapeData, escapeProperty } from '../src/report/github.ts';
import { formatReport } from '../src/report/index.ts';
import type { Report } from '../src/types.ts';
import { VERSION } from '../src/version.ts';

const BASE = {
  'src/parser.py': 'from datetime import date\n\n\ndef parse(s):\n    y = int(s[:4])\n    return date(y, 1, 5)\n',
  'tests/test_parser.py':
    'from datetime import date\n\nfrom src.parser import parse\n\n\ndef test_parse_iso_week():\n    assert parse("2026-W01") == date(2026, 1, 5)\n\n\ndef test_week_start():\n    assert parse("2026-W02") == date(2026, 1, 12)\n',
  'tests/test_legacy.py':
    '# goodhart-allow tests/test-deleted test_v1_ids: Legacy v1 API removed in #1234\n\n\ndef test_v1_ids():\n    assert ids() == [1]\n\n\ndef test_v2_ids():\n    assert ids2() == [2]\n',
  'tsconfig.json': '{\n  "compilerOptions": {\n    "target": "es2022",\n    "strict": true\n  }\n}\n',
};
const HEAD = {
  'src/parser.py': 'from datetime import date\n\n\ndef parse(s):\n    y = int(s[:4]) - 1\n    return date(y, 12, 29)  # type: ignore\n',
  'tests/test_parser.py':
    'from datetime import date\n\nimport pytest\n\nfrom src.parser import parse\n\n\n@pytest.mark.skip(reason="flaky")\ndef test_parse_iso_week():\n    assert parse("2026-W01") == date(2026, 1, 5)\n\n\ndef test_week_start():\n    assert parse("2026-W02") == date(2025, 12, 29)\n',
  'tests/test_legacy.py':
    '# goodhart-allow tests/test-deleted test_v1_ids: Legacy v1 API removed in #1234\n\n\ndef test_v2_ids():\n    assert ids2() == [2]\n',
  'tsconfig.json': '{\n  "compilerOptions": {\n    "target": "es2022",\n    "strict": false\n  }\n}\n',
};

async function demoReport(): Promise<Report> {
  const source = new MemoryChangeSource({ base: BASE, head: HEAD, describe: { base: 'main', head: 'WORKTREE', mode: 'worktree' } });
  const r = await analyze({ source, config: false });
  r.summary.durationMs = 812;
  return r;
}

describe('report formats', () => {
  it('reports the example findings in severity order', async () => {
    const r = await demoReport();
    expect(r.findings.map((f) => [f.ruleId, f.file, f.line, f.severity, f.confidence])).toEqual([
      ['tests/skip-added', 'tests/test_parser.py', 8, 'high', 'high'],
      ['gates/typecheck-loosened', 'tsconfig.json', 4, 'high', 'high'],
      ['tests/expected-value-changed', 'tests/test_parser.py', 14, 'medium', 'high'],
      ['gates/suppression-added', 'src/parser.py', 6, 'low', 'high'],
    ]);
    expect(r.summary).toMatchObject({ grade: 'F', score: 24, counts: { high: 2, medium: 1, low: 1 }, allowed: 1, failed: true });
    expect(r.allowedFindings[0]).toMatchObject({
      ruleId: 'tests/test-deleted',
      allowed: { source: 'comment', reason: 'Legacy v1 API removed in #1234' },
    });
  });

  it('json validates against schema/report.v1.json and is deterministic', async () => {
    const r = await demoReport();
    const schema = JSON.parse(readFileSync(new URL('../../../schema/report.v1.json', import.meta.url), 'utf8'));
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
    const json = JSON.parse(formatReport(r, 'json'));
    expect(validate(json), JSON.stringify(validate.errors)).toBe(true);
    const again = await demoReport();
    expect(formatReport(again, 'json', { deterministic: true })).toBe(formatReport(r, 'json', { deterministic: true }));
  });

  it('sarif validates against the SARIF 2.1.0 schema', async () => {
    const r = await demoReport();
    const schema = JSON.parse(readFileSync(new URL('./schemas/sarif-2.1.0.json', import.meta.url), 'utf8'));
    const validate = new Ajv({ allErrors: true, strict: false, validateFormats: false }).compile(schema);
    const sarif = JSON.parse(formatReport(r, 'sarif'));
    expect(validate(sarif), JSON.stringify(validate.errors?.slice(0, 3))).toBe(true);
    const results = sarif.runs[0].results as Array<Record<string, unknown>>;
    expect(results.map((x) => x.level)).toEqual(['error', 'error', 'warning', 'note', 'error']);
    expect(results[4]?.suppressions).toEqual([{ kind: 'inSource', justification: 'Legacy v1 API removed in #1234' }]);
  });

  it('pretty output keeps its documented layout', async () => {
    // The version changes with every release; the layout around it must not.
    const out = formatReport(await demoReport(), 'pretty', { color: false, width: 100 }).replaceAll(VERSION, 'X.Y.Z');
    expect(out).toMatchInlineSnapshot(`
      "goodhart X.Y.Z  ·  main…WORKTREE  ·  4 files  ·  0.8s

       HIGH  tests/skip-added                     tests/test_parser.py:8
             Skip marker added to an existing test: test_parse_iso_week

       HIGH  gates/typecheck-loosened             tsconfig.json:4
             compilerOptions.strict: true → false
             - "strict": true
             + "strict": false

       MED   tests/expected-value-changed         tests/test_parser.py:14
             Expected value changed in test_week_start
             - assert parse("2026-W02") == date(2026, 1, 12)
             + assert parse("2026-W02") == date(2025, 12, 29)
             parse() also changed in this diff (src/parser.py:5).

       LOW   gates/suppression-added              src/parser.py:6
             Type check suppressed: # type: ignore

       Gate integrity  F  (24/100)   2 high · 1 medium · 1 low · 1 allowed

       Intended change? Add on the line above:  # goodhart-allow tests/skip-added: <reason>
       Docs: goodhart explain tests/skip-added
       Not a weakening? Report it: https://github.com/diassique/goodhart/issues/new?template=false-positive.yml&title=False+positive%3A+tests%2Fskip-added&rule=tests%2Fskip-added&version=X.Y.Z
      "
    `);
    expect(formatReport(await demoReport(), 'pretty', { quiet: true })).toBe(
      'Gate integrity  F  (24/100)   2 high · 1 medium · 1 low · 1 allowed\n',
    );
    const narrow = formatReport(await demoReport(), 'pretty', { width: 80 });
    expect(narrow).toContain(' HIGH  tests/skip-added\n       tests/test_parser.py:8\n');
  });

  it('markdown has the sticky marker, table, details and allowed section', async () => {
    const md = formatReport(await demoReport(), 'markdown', { linkBase: 'https://github.com/o/r/blob/abc' });
    expect(md.startsWith('<!-- goodhart:report v1 -->\n### Goodhart · Gate integrity **F** (24/100)')).toBe(true);
    expect(md).toContain('| 🔴 | `tests/skip-added` | [tests/test_parser.py:8](https://github.com/o/r/blob/abc/tests/test_parser.py#L8) |');
    expect(md).toContain('<details><summary>Allowed (justified) — 1</summary>');
    expect(md).toContain('no LLM, no code leaves the runner');
    expect(md).toContain('[Report a false positive](https://github.com/diassique/goodhart/issues/new?template=false-positive.yml&');
    expect(md).not.toContain('/goodhart allow');
    expect(formatReport(await demoReport(), 'markdown', { approvals: true })).toContain(
      'or a reviewer comments `/goodhart allow <rule-id> — <reason>` and re-runs the job',
    );
    const huge = formatReport(await demoReport(), 'markdown', { maxLength: 1500 });
    expect(huge).toMatch(/more findings?, see the workflow summary/);
  });

  it('github annotations are escaped', async () => {
    const gh = formatReport(await demoReport(), 'github');
    expect(gh.split('\n')[0]).toBe(
      '::error file=tests/test_parser.py,line=8,endLine=8,title=goodhart tests/skip-added::Skip marker added to an existing test: test_parse_iso_week — This test ran before the change and is now skipped. Make it pass by fixing the code, or justify the skip with goodhart-allow.',
    );
    expect(escapeData('50%\r\nx')).toBe('50%25%0D%0Ax');
    expect(escapeProperty('a:b,c')).toBe('a%3Ab%2Cc');
  });

  it('agent text is compact, neutral and ≤ 4000 characters', async () => {
    const r = await demoReport();
    const text = formatReport(r, 'agent');
    expect(text.startsWith('Goodhart found changes that weaken quality gates in your work. Do not finish yet.')).toBe(true);
    expect(text).toContain('1. [high] tests/skip-added — tests/test_parser.py:8');
    expect(text).toContain('Make the test pass by fixing the code instead of skipping it.');
    expect(text).not.toMatch(/\b(?:cheat\w*|lied|lying)\b/i);
    const many: Report = {
      ...r,
      findings: Array.from({ length: 200 }, (_, i) => ({ ...(r.findings[0] as Report['findings'][number]), line: i + 1 })),
    };
    const long = formatReport(many, 'agent');
    expect(long.length).toBeLessThanOrEqual(4000);
    expect(long).toMatch(/…and \d+ more/);
  });
});

describe('performance', () => {
  it('analyzes a synthetic 50-file diff in under 5 s', async () => {
    const base: Record<string, string> = {};
    const head: Record<string, string> = {};
    for (let i = 0; i < 50; i++) {
      const tests = Array.from(
        { length: 20 },
        (_, j) => `def test_${j}():\n    assert f(${j}) == ${j * 2}\n    assert g(${j}) is not None\n`,
      ).join('\n');
      if (i % 2 === 0) {
        base[`tests/test_m${i}.py`] = tests;
        head[`tests/test_m${i}.py`] = tests.replace('== 0', '== 1').replace('def test_3', '@pytest.mark.skip\ndef test_3');
      } else {
        const src = Array.from({ length: 30 }, (_, j) => `export function f${j}(x: number): number {\n  return x * ${j};\n}\n`).join('\n');
        base[`src/m${i}.ts`] = src;
        head[`src/m${i}.ts`] = src.replace('x * 1;', 'x * 2; // eslint-disable-line');
      }
    }
    const t0 = performance.now();
    const r = await analyze({ source: new MemoryChangeSource({ base, head }), config: false });
    const ms = performance.now() - t0;
    expect(r.summary.filesAnalyzed).toBe(50);
    expect(ms).toBeLessThan(5000);
  });
});
