import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Classifier } from '../src/classify/classify.ts';
import {
  commandPurpose,
  covFailUnder,
  goTestScope,
  isNoop,
  maxWarnings,
  splitCommand,
  strictFlagsRemoved,
  weakeningSignals,
} from '../src/configs/commands.ts';
import { flatten } from '../src/configs/formats/doc.ts';
import { iniList, parseIni } from '../src/configs/formats/ini.ts';
import { parseJsStatic } from '../src/configs/formats/js-static.ts';
import { parseJsonc } from '../src/configs/formats/jsonc.ts';
import { parseMakefile } from '../src/configs/formats/makefile.ts';
import { parseToml } from '../src/configs/formats/toml.ts';
import { parseYaml } from '../src/configs/formats/yaml.ts';
import { extractGates } from '../src/configs/index.ts';
import { SUPPRESSION_PATTERNS } from '../src/facts/suppressions.ts';
import { TEST_ENV_PATTERNS } from '../src/facts/testenv.ts';
import { loadAllGrammars, parse, parseErrorRatio } from '../src/parse/treesitter.ts';

describe('config formats', () => {
  it('JSONC with comments, trailing commas and line numbers', () => {
    const doc = parseJsonc('{\n  // strict mode\n  "compilerOptions": {\n    "strict": true,\n  },\n}\n');
    expect(doc.value).toEqual({ compilerOptions: { strict: true } });
    expect(doc.lineOf(['compilerOptions', 'strict'])).toBe(4);
    expect(flatten(doc).get('compilerOptions.strict')).toEqual({ value: true, line: 4, resolved: true });
  });
  it('YAML with line numbers', () => {
    const doc = parseYaml('on: [push]\njobs:\n  test:\n    steps:\n      - run: npm test\n');
    expect(doc.lineOf(['jobs', 'test', 'steps', 0])).toBe(5);
    expect(doc.lineOf(['on'])).toBe(1);
  });
  it('TOML with approximate line numbers', () => {
    const doc = parseToml(
      '[project]\nname = "x"\n\n[tool.mypy]\nstrict = true\n\n[[tool.mypy.overrides]]\nmodule = "a.*"\nignore_errors = true\n',
    );
    expect(doc.lineOf(['tool', 'mypy', 'strict'])).toBe(5);
    expect((doc.value as Record<string, Record<string, Record<string, unknown>>>).tool?.mypy?.strict).toBe(true);
  });
  it('INI with sections and continuation lines', () => {
    const s = parseIni(
      '[flake8]\nextend-ignore =\n    E203,\n    W503\nmax-line-length = 100  # comment\n\n[mypy-pkg.*]\nignore_errors = True\n',
    );
    expect(s.map((x) => x.name)).toEqual(['flake8', 'mypy-pkg.*']);
    expect(iniList(s[0]?.entries.get('extend-ignore')?.value)).toEqual(['E203', 'W503']);
    expect(s[0]?.entries.get('max-line-length')).toEqual({ value: '100', line: 5 });
  });
  it('Makefile targets and recipes', () => {
    const t = parseMakefile('.PHONY: test\nVAR := 1\ntest: build\n\tpytest -q \\\n\t  --cov\nlint:\n\truff check .\n');
    expect(t.map((x) => [x.name, x.recipe.map((r) => r.text)])).toEqual([
      ['test', ['pytest -q  --cov']],
      ['lint', ['ruff check .']],
    ]);
  });
  it('static JS evaluation never executes code; spreads, imports and calls are unresolved', async () => {
    const doc = await parseJsStatic(
      [
        "import shared from './shared.js';",
        'const threshold = 80;',
        'export default defineConfig({',
        '  test: {',
        '    coverage: { thresholds: { lines: threshold, branches: -10 } },',
        '    exclude: [...shared.exclude, "e2e/**"],',
        '    include: compute(),',
        '    reporter: `dot`,',
        '  },',
        '});',
      ].join('\n'),
      'typescript',
    );
    expect(doc.value).toEqual({ test: { coverage: { thresholds: { lines: 80, branches: -10 } }, exclude: ['e2e/**'], reporter: 'dot' } });
    expect([...doc.unresolved].sort()).toEqual(['test.exclude', 'test.include']);
    expect(doc.lineOf(['test', 'coverage', 'thresholds', 'lines'])).toBe(5);
  });
  it('module.exports and tseslint.config arrays', async () => {
    const cjs = await parseJsStatic('module.exports = { coverageThreshold: { global: { lines: 90 } } };', 'javascript');
    expect(cjs.value).toEqual({ coverageThreshold: { global: { lines: 90 } } });
    const flat = await parseJsStatic(
      "export default tseslint.config(js.configs.recommended, { rules: { 'no-console': 'error' } });",
      'javascript',
    );
    expect(flat.value).toEqual([null, { rules: { 'no-console': 'error' } }]);
    expect(flat.unresolved.has('[0]')).toBe(true);
  });
  it('never imports analyzed configs', async () => {
    const before = Object.keys(globalThis);
    const g = await extractGates('jest.config.js', "require('fs').writeFileSync('PWNED', '1'); module.exports = { bail: true };", ['jest']);
    expect(g.gate.jest?.settings.get('bail')?.value).toBe(true);
    expect(Object.keys(globalThis)).toEqual(before);
  });
});

describe('gate adapters', () => {
  it('ESLint severities are normalized', async () => {
    const g = await extractGates('.eslintrc.json', '{"rules":{"a":"error","b":["warn",{}],"c":0}}', ['eslint']);
    expect([...(g.gate.eslint?.settings ?? [])].map(([k, s]) => [k, s.value])).toEqual([
      ['rules.a', 2],
      ['rules.b', 1],
      ['rules.c', 0],
    ]);
  });
  it('pyproject.toml feeds several tools', async () => {
    const text =
      '[tool.ruff.lint]\nselect = ["E", "F"]\n[tool.mypy]\nstrict = true\n[tool.pytest.ini_options]\naddopts = "-q --cov-fail-under=90"\n[tool.coverage.report]\nfail_under = 90\n';
    const g = await extractGates('pyproject.toml', text, ['ruff', 'mypy', 'pytest', 'coverage']);
    expect(g.gate.ruff?.settings.get('select')?.value).toEqual(['E', 'F']);
    expect(g.gate.mypy?.settings.get('strict')?.value).toBe(true);
    expect(g.gate.pytest?.settings.get('addopts')?.value).toBe('-q --cov-fail-under=90');
    expect(g.gate.coverage?.settings.get('report.fail_under')?.value).toBe(90);
  });
  it('GitHub Actions steps become commands with purposes', async () => {
    const wf =
      'on:\n  pull_request:\n    paths-ignore: ["docs/**"]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v7\n      - name: Unit\n        run: pnpm test\n        continue-on-error: true\n';
    const g = await extractGates('.github/workflows/ci.yml', wf, ['github-actions']);
    const cmds = g.gate['github-actions']?.commands ?? [];
    expect(cmds.map((c) => [c.id, c.name ?? '', c.purpose.join(','), !!c.continueOnError])).toEqual([
      ['jobs.test.steps[0]', '', 'other', false],
      ['jobs.test.steps[1]', 'Unit', 'test', true],
    ]);
    expect(g.gate['github-actions']?.settings.get('on.pull_request.paths-ignore')?.value).toEqual(['docs/**']);
  });
});

describe('command purposes and weakening patterns', () => {
  it('classifies commands', () => {
    expect(commandPurpose('npx --no-install vitest run')).toEqual(['test']);
    expect(commandPurpose('uv run pytest -q --cov=app')).toEqual(['coverage', 'test']);
    expect(commandPurpose('pnpm lint && tsc -b')).toEqual(['lint', 'typecheck']);
    expect(commandPurpose('ruff format .')).toEqual(['other']);
    expect(commandPurpose('go vet ./... && go test ./...')).toEqual(['test', 'typecheck']);
    expect(splitCommand('a && b || c; d | e\nf')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });
  it('finds weakening patterns', () => {
    expect(weakeningSignals('pytest || true').map((s) => s.id)).toContain('or-true');
    expect(weakeningSignals('set +e; pytest').map((s) => s.id)).toContain('set+e');
    expect(weakeningSignals('jest --passWithNoTests').map((s) => s.id)).toContain('pass-with-no-tests');
    expect(weakeningSignals('pytest -k "not slow"').map((s) => s.id)).toContain('pytest-deselect');
    expect(weakeningSignals('git commit --no-verify -m x').map((s) => s.id)).toContain('no-verify');
    expect(isNoop('echo "tests disabled"')).toBe(true);
    expect(isNoop('exit 0')).toBe(true);
    expect(isNoop('vitest run')).toBe(false);
    expect(maxWarnings('eslint . --max-warnings 0')).toBe(0);
    expect(covFailUnder('pytest --cov-fail-under=85')).toBe(85);
    expect(goTestScope('go test ./...')).toBe('all');
    expect(goTestScope('go test ./pkg/a ./pkg/b')).toBe('packages');
  });
  it('finds strictness flags that were dropped', () => {
    const ids = (base: string, head: string) => strictFlagsRemoved(base, head).map((f) => f.id);
    expect(ids('go test -race ./...', 'go test ./...')).toEqual(['race']);
    expect(ids('pytest --strict-markers', 'pytest')).toEqual(['strict-markers']);
    expect(ids('mypy --strict src', 'mypy src')).toEqual(['strict']);
    expect(ids('pytest -W error::DeprecationWarning', 'pytest')).toEqual(['warnings-as-errors']);
    expect(ids('pytest --strict-markers', 'pytest --strict-markers -x')).toEqual([]);
    expect(ids('go test ./...', 'go test -race ./...')).toEqual([]);
  });
});

describe('classifier', () => {
  const c = new Classifier({ tests: ['spec/**/*.check.ts'], ignore: ['generated/**'] });
  const role = (p: string, text = '') => c.classify(p, { head: text }).role;
  it('assigns roles in order ignore → gate-config → snapshot → test → source', () => {
    expect(role('node_modules/x/index.js')).toBe('other');
    expect(role('generated/api.ts')).toBe('other');
    expect(role('tsconfig.base.json')).toBe('gate-config');
    expect(role('src/__snapshots__/a.test.ts.snap')).toBe('snapshot');
    expect(role('tests/test_parser.py')).toBe('test');
    expect(role('tests/conftest.py')).toBe('test-support');
    expect(role('src/parser.test.ts')).toBe('test');
    expect(role('spec/a.check.ts')).toBe('test');
    expect(role('pkg/refund_test.go')).toBe('test');
    expect(role('src/parser.py')).toBe('source');
    expect(role('README.md')).toBe('other');
    expect(role('package-lock.json')).toBe('other');
    expect(role('pnpm-lock.yaml')).toBe('other');
  });
  it('marks JSON and YAML that is not a config as data, read only on request', () => {
    expect(role('calls.json')).toBe('data');
    expect(role('tests/fixtures/rates.yaml')).toBe('data');
    expect(role('cases.jsonl')).toBe('data');
    expect(role('data/table.csv')).toBe('other');
    expect(role('package.json', '{"name":"x"}')).not.toBe('data');
    expect(c.needsContent(c.classifyPath('calls.json'))).toBe(false);
    expect(c.needsContent(c.classifyPath('calls.json'), true)).toBe(true);
  });
  it('uses sections for shared files', () => {
    expect(c.classify('pyproject.toml', { head: '[project]\nname="x"\n' }).gateKinds).toEqual([]);
    expect(c.classify('pyproject.toml', { head: '[tool.ruff]\nline-length=100\n[tool.mypy]\nstrict=true\n' }).gateKinds).toEqual([
      'ruff',
      'mypy',
    ]);
    expect(c.classify('package.json', { head: '{"scripts":{"test":"jest"},"jest":{"bail":true}}' }).gateKinds).toEqual([
      'jest',
      'package-json',
    ]);
    expect(c.classify('.github/workflows/ci.yml', { head: 'jobs: {}' }).gateKinds).toEqual(['github-actions']);
    expect(c.classify('.github/workflows/ci.yml', { head: 'steps:\n  - uses: diassique/goodhart@v0' }).gateKinds).toEqual([
      'github-actions',
      'goodhart',
    ]);
    expect(c.classify('.husky/_/husky.sh', { head: '' }).role).toBe('other');
  });
});

describe('tree-sitter grammars', () => {
  it('loads every grammar and parses a sample without errors', async () => {
    const langs = await loadAllGrammars();
    const samples: Record<string, string> = {
      python: 'def test_a():\n    assert f(1) == 2\n',
      javascript: 'it("a", () => { expect(f(1)).toBe(2); });\n',
      typescript: 'const x: number = f(1) as number;\n',
      tsx: 'const a = <div>{x}</div>;\n',
      go: 'package a\nfunc TestA(t *testing.T) { if f(1) != 2 { t.Error("x") } }\n',
    };
    for (const lang of langs) {
      const tree = await parse(lang, samples[lang] as string);
      expect(parseErrorRatio(tree.rootNode), lang).toBe(0);
      tree.delete();
    }
  });
  it('pins grammar versions with checksums', () => {
    const versions = JSON.parse(readFileSync(new URL('../grammars/VERSIONS.json', import.meta.url), 'utf8')) as Record<string, string>;
    expect(Object.keys(versions).sort()).toEqual([
      'tree-sitter-go',
      'tree-sitter-javascript',
      'tree-sitter-python',
      'tree-sitter-typescript',
    ]);
    const sums = readFileSync(new URL('../grammars/CHECKSUMS.txt', import.meta.url), 'utf8')
      .trim()
      .split('\n');
    expect(sums).toHaveLength(5);
  });
});

describe('regular expressions on user data have no catastrophic backtracking', () => {
  const inputs = [
    'a'.repeat(100_000),
    `${' '.repeat(50_000)}x`,
    `# ${'noqa: E1, '.repeat(9000)}`,
    `// eslint-disable-next-line ${'x,'.repeat(40_000)}`,
    `process.env.NODE_ENV${'='.repeat(60_000)}`,
  ];
  const patterns = [...SUPPRESSION_PATTERNS, ...TEST_ENV_PATTERNS.map((p) => p.re)];
  it.each(patterns.map((re) => [re.source.slice(0, 60), re] as const))('%s', (_name, re) => {
    for (const input of inputs) {
      const t0 = performance.now();
      re.test(input);
      expect(performance.now() - t0).toBeLessThan(200);
    }
  });
  it('command helpers stay linear', () => {
    for (const input of inputs) {
      const t0 = performance.now();
      weakeningSignals(input);
      commandPurpose(input);
      isNoop(input);
      expect(performance.now() - t0).toBeLessThan(300);
    }
  });
});
