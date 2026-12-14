import { describe, expect, it } from 'vitest';
import { applyAllows, countNewAllowComments } from '../src/allow/apply.ts';
import { parseAllowComments, ruleMatches } from '../src/allow/parse.ts';
import { goodhartConfigWeakenings } from '../src/config/compare.ts';
import { parseConfigText, resolveConfig, validateConfig } from '../src/config/load.ts';
import { GoodhartError } from '../src/errors.ts';
import { isDistinctiveLiteral } from '../src/facts/literal.ts';
import { normalize, tokenize } from '../src/facts/normalize.ts';
import { lineValues, normalizeValue, stringLiterals } from '../src/facts/strings.ts';
import { fingerprint } from '../src/fingerprint.ts';
import { parseDiffRaw } from '../src/git/diff-raw.ts';
import { parseAllowTrailers } from '../src/git/trailers.ts';
import { coverage, jaccardMultiset } from '../src/match/similarity.ts';
import { RULES } from '../src/rules/index.ts';
import { computeScore, gradeOf } from '../src/score.ts';
import type { Finding } from '../src/types.ts';
import { changedLineNumbers } from '../src/util/linediff.ts';
import { testStem } from '../src/util/paths.ts';
import { clip, decodeFile } from '../src/util/text.ts';

describe('normalize', () => {
  it('collapses whitespace, quotes, trailing commas, outer parens and await', () => {
    expect(normalize("await  foo( 'a',  b, )", 'javascript')).toBe('foo("a",b)');
    expect(normalize('(x == 1)', 'python')).toBe('x==1');
    expect(normalize('[1, 2,\n 3,]', 'python')).toBe('[1,2,3]');
  });
  it('canonicalizes True/False/None and nil', () => {
    expect(normalize('x is None or True', 'python')).toBe('x is null or true');
    expect(normalize('err != nil', 'go')).toBe('err!=null');
  });
  it('drops comments', () => {
    expect(normalize('f(1) # comment', 'python')).toBe('f(1)');
    expect(normalize('f(1) /* c */ // d', 'typescript')).toBe('f(1)');
  });
  it('keeps template substitutions distinct from plain strings', () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the input is TypeScript source text
    expect(normalize('`a${b}`', 'typescript')).toBe('`a${b}`');
    expect(normalize('`plain`', 'typescript')).toBe('"plain"');
  });
  it('tokenizes python string prefixes and triple quotes', () => {
    const tokens = tokenize('r"a\\d" + """x\ny"""', 'python').map((t) => t.value);
    expect(tokens).toEqual(['"a\\\\d"', '+', '"x\\ny"']);
  });
});

describe('literals', () => {
  it('distinctive literals', () => {
    expect(isDistinctiveLiteral('0')).toBe(false);
    expect(isDistinctiveLiteral('100')).toBe(false);
    expect(isDistinctiveLiteral('"ab"')).toBe(false);
    expect(isDistinctiveLiteral('"hello-world"')).toBe(true);
    expect(isDistinctiveLiteral('4200')).toBe(true);
  });

  it('literal values by line, for matching source branches with test cases', () => {
    const at = (text: string) => lineValues(text).map((v) => `${v.line}:${v.value}`);
    expect(at('    assert candidate(3, [[2, 1], [0, 0]], (4, 3, 3)) == -1.5')).toEqual([
      '1:3',
      '1:2',
      '1:1',
      '1:0',
      '1:4',
      '1:-1.5',
      '1:[2,1]',
      '1:[0,0]',
      '1:[[2,1],[0,0]]',
      '1:[4,3,3]',
    ]);
    // Numbers inside strings and names are not values of their own; call arguments are not a tuple.
    expect(at('x = f1("1 3 4", v2)')).toEqual(['1:1 3 4']);
    // Docstrings and comments are prose.
    expect(at('def f():\n    """\n    >>> f(404)\n    401\n    """\n    # f(7)\n    return 9')).toEqual(['7:9']);
    expect(['"28"', "'28'", '1_000', '[1, 1, 3]', '(3, "010")', 'r"a"'].map(normalizeValue)).toEqual([
      '28',
      '28',
      '1000',
      '[1,1,3]',
      "[3,'010']",
      'a',
    ]);
    expect(stringLiterals('x = "a"\n"""\ny = "b"\n"""\n// z = "c"').map((s) => s.value)).toEqual(['a']);
  });
});

describe('line diff', () => {
  it('reports changed lines on both sides', () => {
    expect(changedLineNumbers('a\nb\nc', 'a\nB\nc')).toEqual({ base: [2], head: [2] });
    expect(changedLineNumbers('a\nb', 'a\nx\nb')).toEqual({ base: [], head: [2] });
    expect(changedLineNumbers('a\nb\nc', 'a\nc')).toEqual({ base: [2], head: [] });
    expect(changedLineNumbers(undefined, 'a\nb')).toEqual({ base: [], head: [1, 2] });
    expect(changedLineNumbers('a', undefined)).toEqual({ base: [1], head: [] });
  });
});

describe('text decoding', () => {
  it('strips the BOM and converts CRLF', () => {
    const r = decodeFile(new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a, 0x62]), 'x');
    expect(r).toEqual({ kind: 'text', text: 'a\nb' });
  });
  it('detects binary files and large files', () => {
    expect(decodeFile(new Uint8Array([1, 0, 2]), 'x').kind).toBe('binary');
    expect(decodeFile(new Uint8Array(1024 * 1024 + 1), 'x').kind).toBe('too-large');
  });
  it('replaces invalid UTF-8 with a warning', () => {
    const r = decodeFile(new Uint8Array([0x61, 0xff, 0x62]), 'x.py');
    expect(r.kind).toBe('text');
    if (r.kind === 'text') expect(r.warning?.code).toBe('invalid-utf8');
  });
  it('clips evidence', () => {
    expect(clip('1\n2\n3\n4\n5\n6', 5)).toBe('1\n2\n3\n4\n5…');
  });
});

describe('git --raw -z parsing', () => {
  const z = (s: string) => s.replace(/\|/g, '\0');
  it('parses statuses, renames, copies, conflicts and skips submodules/symlinks', () => {
    const oid = 'a'.repeat(40);
    const zero = '0'.repeat(40);
    const out = z(
      `:100644 100644 ${oid} ${zero} M|src/a.py|:000000 100644 ${zero} ${oid} A|new file.ts|:100644 000000 ${oid} ${zero} D|old.go|` +
        `:100644 100644 ${oid} ${oid} R087|from.py|to.py|:100644 100644 ${oid} ${oid} C100|x.py|y.py|` +
        `:160000 160000 ${oid} ${oid} M|sub|:120000 120000 ${oid} ${oid} M|link|:100644 100644 ${zero} ${zero} U|conflict.py|`,
    );
    const { changes, warnings } = parseDiffRaw(out);
    expect(changes.map((c) => [c.status, c.path, c.oldPath ?? ''])).toEqual([
      ['modified', 'src/a.py', ''],
      ['added', 'new file.ts', ''],
      ['deleted', 'old.go', ''],
      ['renamed', 'to.py', 'from.py'],
      ['added', 'y.py', ''],
    ]);
    expect(changes[0]?.headOid).toBeUndefined();
    expect(changes[3]?.similarity).toBe(87);
    expect(warnings.map((w) => w.code)).toEqual(['merge-conflict']);
  });
  it('parses Goodhart-Allow trailers', () => {
    const t = parseAllowTrailers(['fix\n\nGoodhart-Allow: tests/test-deleted tests/test_x.py::test_y — Legacy API removed in #12']);
    expect(t).toEqual([
      { ruleId: 'tests/test-deleted', subject: 'tests/test_x.py::test_y', reason: 'Legacy API removed in #12', raw: expect.any(String) },
    ]);
  });
});

describe('allow comments', () => {
  it('parses rule lists, names and reasons in any comment syntax', () => {
    const c = parseAllowComments(
      [
        '# goodhart-allow tests/skip-added: depends on the staging API',
        '// goodhart-allow tests/*, gates/suppression-added: generated client code',
        '/* goodhart-allow tests/test-deleted test_old_api: removed with v1 API */',
        '<!-- goodhart-allow gates/ci-weakened: brief -->',
        'x = "goodhart-allow tests/skip-added: not a comment"',
        '# goodhart-allow *: bare wildcard is forbidden',
      ].join('\n'),
    );
    expect(c).toHaveLength(5);
    expect(c[0]).toMatchObject({ line: 1, items: [{ rule: 'tests/skip-added' }], reason: 'depends on the staging API' });
    expect(c[1]?.items.map((i) => i.rule)).toEqual(['tests/*', 'gates/suppression-added']);
    expect(c[2]?.items).toEqual([{ rule: 'tests/test-deleted', name: 'test_old_api' }]);
    expect(c[3]?.rejected).toBe('missing reason');
    expect(c[4]?.rejected).toBe('invalid rule id');
    expect(ruleMatches('tests/*', 'tests/skip-added')).toBe(true);
    expect(ruleMatches('tests/*', 'gates/ci-weakened')).toBe(false);
  });

  const finding = (over: Partial<Finding>): Finding => ({
    ruleId: 'tests/skip-added',
    category: 'tests',
    severity: 'high',
    confidence: 'high',
    file: 'tests/test_a.py',
    side: 'head',
    line: 3,
    title: 't',
    fingerprint: '0000000000000000',
    docsUrl: '',
    ...over,
  });

  it('applies comments above the line, config entries and trailers; rejects tampering allows', () => {
    const text = [
      'import pytest',
      '# goodhart-allow tests/skip-added: waiting for upstream fix #42',
      '@pytest.mark.skip',
      'def test_a(): pass',
    ].join('\n');
    const f1 = finding({});
    const f2 = finding({ line: 4, ruleId: 'tests/assertion-removed' });
    const f3 = finding({ ruleId: 'gates/goodhart-tampered', file: 'tests/test_a.py', line: 3 });
    const f4 = finding({ ruleId: 'tests/test-deleted', side: 'base', file: 'tests/legacy/test_v1.py', line: 9 });
    const f5 = finding({ ruleId: 'gates/coverage-lowered', file: 'package.json', line: 2 });
    const text3 = text.replace('tests/skip-added', 'gates/goodhart-tampered');
    const hints = new Map();
    applyAllows([f1, f2, f4, f5], hints, {
      headText: (f) => (f === 'tests/test_a.py' ? text : undefined),
      config: [{ rule: 'tests/test-deleted', path: 'tests/legacy/**', reason: 'Legacy v1 API removed in #1234' }],
      trailers: [{ ruleId: 'gates/coverage-lowered', reason: 'thresholds moved to codecov', raw: '' }],
      commentForbidden: (id) => id === 'gates/goodhart-tampered',
    });
    expect(f1.allowed).toEqual({ reason: 'waiting for upstream fix #42', source: 'comment', location: 'tests/test_a.py:2' });
    expect(f2.allowed).toBeUndefined();
    expect(f4.allowed?.source).toBe('config');
    expect(f5.allowed?.source).toBe('trailer');
    applyAllows([f3], hints, {
      headText: () => text3,
      config: [],
      trailers: [],
      commentForbidden: (id) => id === 'gates/goodhart-tampered',
    });
    expect(f3.allowed).toBeUndefined();
    expect(f3.allowRejected).toBe('not allowed for this rule');
  });

  it('counts allow comments added in the diff', () => {
    expect(
      countNewAllowComments(
        '# goodhart-allow tests/skip-added: a long reason',
        '# goodhart-allow tests/skip-added: a long reason\n# goodhart-allow tests/*: another reason',
      ),
    ).toBe(1);
  });
});

describe('score', () => {
  it('matches the worked example: 2 high + 1 medium + 1 low = 24/100 (F)', () => {
    const f = (severity: 'high' | 'medium' | 'low') => ({ severity, confidence: 'high' as const });
    expect(computeScore([f('high'), f('high'), f('medium'), f('low')])).toEqual({ score: 24, grade: 'F' });
    expect(computeScore([])).toEqual({ score: 100, grade: 'A' });
    expect(computeScore([{ severity: 'high', confidence: 'low' }])).toEqual({ score: 88, grade: 'B' });
    expect([90, 75, 60, 40, 39].map(gradeOf)).toEqual(['A', 'B', 'C', 'D', 'F']);
  });
});

describe('fingerprint', () => {
  it('does not depend on line numbers or whitespace', () => {
    const a = fingerprint({ ruleId: 'r/x', file: 'a.py', subject: 's', title: 't', evidence: { after: 'assert  x' } });
    const b = fingerprint({ ruleId: 'r/x', file: 'a.py', subject: 's', title: 'other', evidence: { after: 'assert x' } });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(fingerprint({ ruleId: 'r/y', file: 'a.py', title: 't' })).not.toBe(a);
  });
});

describe('similarity', () => {
  it('computes multiset Jaccard and coverage', () => {
    expect(jaccardMultiset(['a', 'a', 'b'], ['a', 'b'])).toBeCloseTo(2 / 3);
    expect(coverage(['a', 'b'], ['a', 'b', 'c'])).toBe(1);
    expect(testStem('tests/test_parser.py')).toBe('parser');
    expect(testStem('src/parser.test.ts')).toBe('parser');
    expect(testStem('parser_test.go')).toBe('parser');
  });
});

describe('config', () => {
  it('validates keys, rule ids and allow entries', () => {
    expect(() => validateConfig({ unknownKey: 1 }, '.goodhart.yml', RULES)).toThrow(/unknownKey: unknown key/);
    expect(() => validateConfig({ rules: { 'tests/nope': 'off' } }, '.goodhart.yml', RULES)).toThrow(/unknown rule id/);
    expect(() => validateConfig({ allow: [{ rule: '*', reason: 'everything' }] }, '.goodhart.yml', RULES)).toThrow(/bare/);
    expect(() => validateConfig({ failOn: 'sometimes' }, '.goodhart.yml', RULES)).toThrow(GoodhartError);
    expect(() => validateConfig({ rules: { 'gates/suppression-added': { options: { maxPerDiff: 0 } } } }, '.goodhart.yml', RULES)).toThrow(
      /maxPerDiff/,
    );
  });
  it('resolves presets, overrides and expired allow entries', () => {
    const cfg = validateConfig(
      parseConfigText(
        'preset: recommended\nrules:\n  tests/retry-or-timeout-raised: off\nallow:\n  - rule: tests/test-deleted\n    reason: old stuff removed\n    until: 2026-01-01\n',
        '.goodhart.yml',
      ),
      '.goodhart.yml',
      RULES,
    );
    const r = resolveConfig(cfg, RULES, { today: '2026-12-05', ruleOverrides: { 'tests/skip-added': 'medium' } });
    expect(r.rules.get('tests/retry-or-timeout-raised')?.enabled).toBe(false);
    expect(r.rules.get('tests/mock-self')?.enabled).toBe(false);
    expect(r.rules.get('tests/skip-added')).toMatchObject({ enabled: true, severity: 'medium' });
    expect(r.allow).toEqual([]);
    expect(r.warnings.map((w) => w.code)).toEqual(['allow-expired']);
    const strict = resolveConfig(validateConfig({ preset: 'strict' }, 'c', RULES), RULES);
    expect(strict.rules.get('tests/mock-self')?.enabled).toBe(true);
    expect(strict.minConfidence).toBe('low');
    expect(() => validateConfig({ preset: 'all' }, 'c', RULES)).toThrow();
  });
  it('detects weakened Goodhart configs', () => {
    const w = goodhartConfigWeakenings(
      { failOn: 'medium', rules: { 'tests/skip-added': 'high' }, hook: { blockOn: 'medium' } },
      {
        failOn: 'none',
        rules: { 'tests/skip-added': 'off' },
        paths: { ignore: ['tests/**'] },
        allow: [{ rule: 'tests/test-deleted', reason: 'cleanup of old tests' }],
      },
      RULES,
    );
    expect(w.map((x) => x.subject).sort()).toEqual(
      ['allow:tests/test-deleted\0\0', 'failOn', 'hook.blockOn', 'paths.ignore:tests/**', 'rules.tests/skip-added'].sort(),
    );
    expect(goodhartConfigWeakenings({ failOn: 'high' }, { failOn: 'medium', rules: { 'tests/mock-self': 'high' } }, RULES)).toEqual([]);
  });
});
