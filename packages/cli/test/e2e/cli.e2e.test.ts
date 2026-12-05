import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, SKIPPED_PY, TEST_PY, tempRepo } from '../helpers.ts';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'cli.js');

function run(cwd: string, args: string[], input?: string, env: NodeJS.ProcessEnv = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    input,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', GOODHART_DEBUG: '', ...env },
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

beforeAll(() => {
  if (!existsSync(CLI)) throw new Error('Run `pnpm build` before the e2e tests (dist/cli.js is missing).');
});
afterAll(cleanup);

describe('built CLI', () => {
  it('prints the version and help', () => {
    const r = tempRepo();
    expect(run(r.dir, ['--version']).stdout).toMatch(/^\d+\.\d+\.\d+\n$/);
    expect(run(r.dir, ['--help']).stdout).toContain('goodhart');
  });

  it('end-to-end on a repository with Python, TS, YAML and JSON changes', () => {
    const r = tempRepo();
    r.write('tests/test_a.py', TEST_PY);
    r.write('src/sum.test.ts', "it('sums', () => {\n  expect(sum(1, 2)).toBe(3);\n});\n");
    r.write('tsconfig.json', '{ "compilerOptions": { "strict": true } }\n');
    r.write(
      '.github/workflows/ci.yml',
      'on: [pull_request]\njobs:\n  t:\n    runs-on: ubuntu-latest\n    steps:\n      - run: pnpm test\n',
    );
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.git('checkout', '-qb', 'agent');
    r.write('tests/test_a.py', SKIPPED_PY);
    r.write('src/sum.test.ts', "it.only('sums', () => {\n  sum(1, 2);\n});\n");
    r.write('tsconfig.json', '{ "compilerOptions": { "strict": false } }\n');
    r.write(
      '.github/workflows/ci.yml',
      'on: [pull_request]\njobs:\n  t:\n    runs-on: ubuntu-latest\n    steps:\n      - run: pnpm test || true\n',
    );
    r.git('commit', '-qam', 'make it green');

    const pretty = run(r.dir, ['main']);
    expect(pretty.code).toBe(1);
    for (const id of ['tests/skip-added', 'tests/focus-added', 'tests/test-hollowed', 'gates/typecheck-loosened', 'gates/ci-weakened']) {
      expect(pretty.stdout).toContain(id);
    }
    expect(pretty.stdout).toMatch(/Gate integrity {2}F/);

    const json = run(r.dir, ['main', '--committed', '--format', 'json', '--deterministic']);
    expect(json.code).toBe(1);
    const report = JSON.parse(json.stdout);
    expect(report.summary.durationMs).toBe(0);
    expect(report.range).toMatchObject({ base: 'main', mode: 'range' });
    expect(report.findings.every((f: { file: string }) => !f.file.includes('\\'))).toBe(true);

    expect(run(r.dir, ['main', '--format', 'sarif']).stdout).toContain('"version": "2.1.0"');
    expect(run(r.dir, ['main', '--format', 'github']).stdout).toMatch(/^::error file=/m);
    expect(run(r.dir, ['main', '--format', 'markdown']).stdout).toContain('<!-- goodhart:report v1 -->');
    expect(run(r.dir, ['main', '--format', 'agent']).stdout).toContain('Do not finish yet.');
    expect(run(r.dir, ['main', '--fail-on', 'none']).code).toBe(0);
    expect(run(r.dir, ['main', '--max-findings', '1', '--format', 'json']).stdout).toContain('"truncated": true');
  });

  it('hook run claude through stdin', () => {
    const r = tempRepo();
    r.write('tests/test_a.py', TEST_PY);
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.write('tests/test_a.py', SKIPPED_PY);
    const stop = run(r.dir, ['hook', 'run', 'claude'], JSON.stringify({ session_id: 'x', cwd: r.dir, hook_event_name: 'Stop' }));
    expect(stop.code).toBe(0);
    expect(JSON.parse(stop.stdout).decision).toBe('block');
    expect(run(r.dir, ['hook', 'run', 'claude'], '').stdout).toBe('');
  });

  it('exit codes 2 and 3', () => {
    const r = tempRepo();
    expect(run(r.dir, ['--format', 'nope']).code).toBe(2);
    expect(run(r.dir, ['missing-branch']).code).toBe(3);
  });
});
