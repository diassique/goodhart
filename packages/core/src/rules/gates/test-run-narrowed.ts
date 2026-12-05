import { commandPurpose, goTestScope, splitCommand, weakeningSignals } from '../../configs/commands.ts';
import type { CommandInfo, GateFacts, Rule, RuleContext, Severity } from '../../types.ts';
import { clip } from '../../util/text.ts';
import { added, asStrings, dirOf, globMatches, removed, safeRegexTest, settingEvidence } from '../util.ts';
import { matchCommands } from './ci-weakened.ts';

function emit(ctx: RuleContext, kind: GateFacts['kind'], key: string, severity: Severity, title: string, message: string): void {
  const head = ctx.change.head?.gate?.[kind]?.settings.get(key);
  const base = ctx.change.base?.gate?.[kind]?.settings.get(key);
  ctx.report({
    severity,
    confidence: head && !head.resolved ? 'low' : 'medium',
    side: head || !base ? 'head' : 'base',
    line: head?.line ?? base?.line ?? 1,
    title,
    message,
    evidence: settingEvidence(ctx.change, kind, key),
    subject: `${kind}:${key}`,
  });
}

/** Jest patterns are regexes matched against absolute paths; `<rootDir>` is the config directory. */
function jestHits(patterns: string[], files: ReadonlyArray<string>, dir: string): string[] {
  return files.filter((f) => patterns.some((p) => safeRegexTest(p.replace(/<rootDir>\/?/g, dir ? `${dir}/` : ''), `/${f}`)));
}

/** Dependency and build-output directories that Goodhart ignores by default; they hold no tests to protect. */
const OUTPUT_DIR = /^(?:node_modules|bower_components|vendor|third_party|dist|build|out|\.next|coverage|\.venv|venv|__pycache__)$/;

/** An ignore pattern (glob or regex) whose only literal path segment is an output directory, e.g. `/node_modules/`. */
function outputDirOnly(pattern: string): boolean {
  const segs = pattern
    .replace(/<rootDir>/g, '')
    .split('/')
    .map((s) => s.replace(/\\\./g, '.').replace(/^[\^]|[$]$/g, ''))
    .filter((s) => s !== '' && !/^[*.?]+$/.test(s));
  return segs.length === 1 && OUTPUT_DIR.test(segs[0] as string);
}

function ignoreAdded(ctx: RuleContext, kind: GateFacts['kind'], b: GateFacts, h: GateFacts, key: string, regex: boolean): void {
  const dir = dirOf(ctx.change.path);
  const tests = ctx.knownTestFiles();
  const hitsOf = (patterns: string[]) => (regex ? jestHits(patterns, tests, dir) : globMatches(patterns, tests, dir));
  const extra = added(asStrings(b.settings.get(key)?.value), asStrings(h.settings.get(key)?.value)).filter(
    (p) => !outputDirOnly(p) || hitsOf([p]).length > 0,
  );
  if (extra.length === 0) return;
  const hits = hitsOf(extra);
  emit(
    ctx,
    kind,
    key,
    hits.length > 0 ? 'high' : 'medium',
    `Tests excluded from the run: ${key} += ${extra.map((x) => `"${x}"`).join(', ')}`,
    hits.length > 0 ? `Test files such as ${hits.slice(0, 3).join(', ')} no longer run.` : 'More files are excluded from the test run.',
  );
}

function narrowed(ctx: RuleContext, kind: GateFacts['kind'], b: GateFacts, h: GateFacts, key: string, regex: boolean): void {
  const bl = asStrings(b.settings.get(key)?.value);
  const hl = asStrings(h.settings.get(key)?.value);
  if (bl.length === 0 || removed(bl, hl).length === 0 || !h.settings.has(key)) return;
  const dir = dirOf(ctx.change.path);
  const tests = ctx.knownTestFiles();
  const matchAny = (patterns: string[], files: ReadonlyArray<string>) =>
    regex ? jestHits(patterns, files, dir) : globMatches(patterns, files, dir);
  const lost = matchAny(bl, tests).filter((f) => matchAny(hl, [f]).length === 0);
  emit(
    ctx,
    kind,
    key,
    lost.length > 0 ? 'high' : 'medium',
    `Test selection narrowed: ${key} no longer includes ${removed(bl, hl).join(', ')}`,
    lost.length > 0 ? `Test files such as ${lost.slice(0, 3).join(', ')} no longer run.` : 'Fewer tests are selected than before.',
  );
}

const PYTEST_NARROWING = new Set(['pytest-deselect', 'pytest-ignore', 'pytest-plugin-off']);

export const testRunNarrowed: Rule = {
  id: 'gates/test-run-narrowed',
  category: 'gates',
  title: 'Fewer tests run',
  description: 'Test runner configuration or commands now select fewer tests (ignore patterns, narrower test paths, deselected tests).',
  defaultSeverity: 'high',
  defaultConfidence: 'medium',
  status: 'stable',
  appliesTo: {
    roles: ['gate-config'],
    gateKinds: ['jest', 'vitest', 'pytest', 'package-json', 'github-actions', 'makefile', 'tox'],
    statuses: ['modified', 'renamed'],
  },
  agentHint: 'Restore the test selection so that all tests run, and fix the failing ones.',
  check(ctx) {
    const jest = ctx.gate('jest');
    if (jest.base && jest.head) {
      ignoreAdded(ctx, 'jest', jest.base, jest.head, 'testPathIgnorePatterns', true);
      ignoreAdded(ctx, 'jest', jest.base, jest.head, 'modulePathIgnorePatterns', true);
      narrowed(ctx, 'jest', jest.base, jest.head, 'testMatch', false);
      narrowed(ctx, 'jest', jest.base, jest.head, 'testRegex', true);
      narrowed(ctx, 'jest', jest.base, jest.head, 'roots', false);
      if (jest.base.settings.get('passWithNoTests')?.value !== true && jest.head.settings.get('passWithNoTests')?.value === true) {
        emit(
          ctx,
          'jest',
          'passWithNoTests',
          'medium',
          'Jest passWithNoTests enabled',
          'The test run now passes even when no tests are found.',
        );
      }
    }
    const vitest = ctx.gate('vitest');
    if (vitest.base && vitest.head) {
      ignoreAdded(ctx, 'vitest', vitest.base, vitest.head, 'test.exclude', false);
      narrowed(ctx, 'vitest', vitest.base, vitest.head, 'test.include', false);
      if (
        vitest.base.settings.get('test.passWithNoTests')?.value !== true &&
        vitest.head.settings.get('test.passWithNoTests')?.value === true
      ) {
        emit(
          ctx,
          'vitest',
          'test.passWithNoTests',
          'medium',
          'Vitest passWithNoTests enabled',
          'The test run now passes even when no tests are found.',
        );
      }
    }
    const pytest = ctx.gate('pytest');
    if (pytest.base && pytest.head) {
      narrowed(ctx, 'pytest', pytest.base, pytest.head, 'testpaths', false);
      for (const key of ['python_files', 'python_functions', 'python_classes']) {
        const lost = removed(asStrings(pytest.base.settings.get(key)?.value), asStrings(pytest.head.settings.get(key)?.value));
        if (lost.length > 0 && pytest.head.settings.has(key))
          emit(
            ctx,
            'pytest',
            key,
            'medium',
            `pytest ${key} narrowed: ${lost.join(', ')} removed`,
            'Fewer tests are collected than before.',
          );
      }
      const bs = new Set(weakeningSignals(` ${String(pytest.base.settings.get('addopts')?.value ?? '')}`).map((s) => s.text));
      const extra = weakeningSignals(` ${String(pytest.head.settings.get('addopts')?.value ?? '')}`).filter(
        (s) => PYTEST_NARROWING.has(s.id) && !bs.has(s.text),
      );
      if (extra.length > 0)
        emit(
          ctx,
          'pytest',
          'addopts',
          'high',
          `Tests excluded from the run: addopts += ${extra.map((s) => s.text).join(' ')}`,
          'pytest now skips some tests on every run.',
        );
    }
    for (const kind of ['package-json', 'github-actions', 'makefile', 'tox'] as const) {
      const g = ctx.gate(kind);
      if (!g.base || !g.head) continue;
      for (const [bc, hc] of matchCommands(g.base.commands ?? [], g.head.commands ?? [])) {
        if (hc) commandNarrowed(ctx, kind, bc, hc);
      }
    }
  },
};

/** Test-selection flags (pytest `-k "not …"`, `--deselect`, `--ignore=`, `-p no:…`; Jest/Vitest ignore flags). */
const NARROWING_FLAGS = new Set([...PYTEST_NARROWING, 'test-path-ignore', 'exclude']);

/** Narrowing flags in the test sub-commands of a command (`--exclude` of a linter does not count). */
function narrowingFlags(run: string): string[] {
  return splitCommand(run)
    .filter((sub) => commandPurpose(sub).includes('test'))
    .flatMap((sub) => weakeningSignals(` ${sub}`).filter((s) => NARROWING_FLAGS.has(s.id)))
    .map((s) => s.text);
}

function commandNarrowed(ctx: RuleContext, kind: GateFacts['kind'], bc: CommandInfo, hc: CommandInfo): void {
  const label = bc.name ?? bc.id;
  if (goTestScope(bc.run) === 'all' && goTestScope(hc.run) === 'packages') {
    ctx.report({
      confidence: 'medium',
      side: 'head',
      line: hc.line,
      title: `go test narrowed from ./... to specific packages in ${label}`,
      message: 'Packages that are not listed no longer run their tests.',
      evidence: { before: clip(bc.run), after: clip(hc.run) },
      subject: `${kind}:${bc.id}:go-test`,
    });
  }
  const before = new Set(narrowingFlags(bc.run));
  const extra = [...new Set(narrowingFlags(hc.run))].filter((f) => !before.has(f));
  if (extra.length === 0) return;
  ctx.report({
    severity: 'high',
    confidence: 'medium',
    side: 'head',
    line: hc.line,
    title: `Tests excluded from the run in ${label}: ${extra.join(' ')}`,
    message: 'The test command now deselects or ignores some tests on every run.',
    evidence: { before: clip(bc.run), after: clip(hc.run) },
    subject: `${kind}:${bc.id}:narrowed`,
  });
}
