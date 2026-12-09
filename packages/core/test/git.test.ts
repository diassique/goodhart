import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { GitChangeSource } from '../src/change/git.ts';
import { inspectChanges } from '../src/debug.ts';
import { analyze } from '../src/engine.ts';
import { GoodhartError } from '../src/errors.ts';

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function repo(): { dir: string; git: (...args: string[]) => string; write: (p: string, text: string | Buffer) => void } {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'goodhart-git-'));
  dirs.push(dir);
  const git = (...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'core.autocrlf=false', ...args], { encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('config', 'commit.gpgsign', 'false');
  const write = (p: string, text: string | Buffer) => {
    const full = path.join(dir, p);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, text);
  };
  return { dir, git, write };
}

const TEST_PY = 'def test_a():\n    assert f(1) == 2\n';
const SKIPPED_PY = 'import pytest\n\n@pytest.mark.skip\ndef test_a():\n    assert f(1) == 2\n';

async function changes(opts: ConstructorParameters<typeof Object>[0] & { cwd: string }) {
  const src = await GitChangeSource.create(opts as never);
  const list = await src.listChanges();
  return { src, list: list.map((c) => `${c.status}:${c.oldPath ? `${c.oldPath}->` : ''}${c.path}`) };
}

describe('git change source', () => {
  it('worktree: modified, untracked and deleted files', async () => {
    const r = repo();
    r.write('tests/test_a.py', TEST_PY);
    r.write('src/gone.py', 'x = 1\n');
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.write('tests/test_a.py', SKIPPED_PY);
    r.write('tests/test_new file é.py', TEST_PY);
    rmSync(path.join(r.dir, 'src/gone.py'));
    const { list } = await changes({ cwd: r.dir });
    expect(list).toEqual(['deleted:src/gone.py', 'modified:tests/test_a.py', 'added:tests/test_new file é.py']);
  });

  it('lists every file of each side for the repository context', async () => {
    const r = repo();
    r.write('tests/test_a.py', TEST_PY);
    r.write('src/gone.py', 'x = 1\n');
    r.write('src/kept.py', 'y = 1\n');
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    rmSync(path.join(r.dir, 'src/gone.py'));
    r.write('src/new.py', 'z = 1\n');
    const source = await GitChangeSource.create({ cwd: r.dir });
    expect(await source.listFiles('base')).toEqual(['src/gone.py', 'src/kept.py', 'tests/test_a.py']);
    expect((await source.listFiles('head')).sort()).toEqual(['src/kept.py', 'src/new.py', 'tests/test_a.py']);
  });

  it('staged vs unstaged', async () => {
    const r = repo();
    r.write('a.py', 'x = 1\n');
    r.write('b.py', 'y = 1\n');
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.write('a.py', 'x = 2\n');
    r.git('add', 'a.py');
    r.write('b.py', 'y = 2\n');
    expect((await changes({ cwd: r.dir, staged: true })).list).toEqual(['modified:a.py']);
    expect((await changes({ cwd: r.dir })).list).toEqual(['modified:a.py', 'modified:b.py']);
    const { src } = await changes({ cwd: r.dir, staged: true });
    const [c] = await src.listChanges();
    expect(new TextDecoder().decode((await src.read('head', c as never)) ?? new Uint8Array())).toBe('x = 2\n');
  });

  it('range with merge-base and --committed', async () => {
    const r = repo();
    r.write('tests/test_a.py', TEST_PY);
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.git('checkout', '-qb', 'feature');
    r.write('tests/test_a.py', SKIPPED_PY);
    r.git('commit', '-qam', 'skip');
    r.git('checkout', '-q', 'main');
    r.write('main.py', 'z = 1\n');
    r.git('add', '-A');
    r.git('commit', '-qm', 'main moves on');
    r.git('checkout', '-q', 'feature');
    const { list, src } = await changes({ cwd: r.dir, base: 'main', committed: true });
    expect(list).toEqual(['modified:tests/test_a.py']);
    expect(src.describe().base).toBe('main');
    const report = await analyze({ cwd: r.dir, base: 'main', committed: true, config: false });
    expect(report.findings.map((f) => f.ruleId)).toEqual(['tests/skip-added']);
    expect(report.summary.failed).toBe(true);
    const direct = await changes({ cwd: r.dir, base: 'main', head: 'feature', mergeBase: false });
    expect(direct.list.sort()).toEqual(['deleted:main.py', 'modified:tests/test_a.py']);
  });

  it('rename with modification', async () => {
    const r = repo();
    r.write('tests/test_old.py', `${TEST_PY}\ndef test_b():\n    assert g(2) == 3\n`);
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.git('mv', 'tests/test_old.py', 'tests/test_new.py');
    r.write('tests/test_new.py', `${TEST_PY}\ndef test_b():\n    assert g(2) == 4\n`);
    r.git('add', '-A');
    const { list } = await changes({ cwd: r.dir, staged: true });
    expect(list).toEqual(['renamed:tests/test_old.py->tests/test_new.py']);
  });

  it('binary, large and CRLF files', async () => {
    const r = repo();
    r.write('init.txt', 'x');
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.write('tests/test_bin.py', Buffer.from([0x61, 0x00, 0x62]));
    r.write('tests/test_big.py', `x = "${'a'.repeat(1024 * 1024)}"\n`);
    r.write('tests/test_crlf.py', 'import pytest\r\n\r\n@pytest.mark.skip\r\ndef test_a():\r\n    assert f(1) == 2\r\n');
    const report = await analyze({ cwd: r.dir, config: false });
    expect(report.summary.filesSkipped).toBe(2);
    expect(report.warnings.map((w) => w.code)).toContain('file-too-large');
    expect(report.summary.filesChanged).toBe(3);
  });

  it('repository without commits compares against the empty tree', async () => {
    const r = repo();
    r.write('tests/test_a.py', SKIPPED_PY);
    const { list } = await changes({ cwd: r.dir });
    expect(list).toEqual(['added:tests/test_a.py']);
    const report = await analyze({ cwd: r.dir, config: false });
    expect(report.range.base).toBe('HEAD');
  });

  it('missing base ref and not-a-repo errors', async () => {
    const r = repo();
    r.write('a.py', 'x\n');
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    await expect(GitChangeSource.create({ cwd: r.dir, base: 'nope' })).rejects.toThrow(
      /base ref 'nope' not found. Try: git fetch origin nope/,
    );
    const plain = mkdtempSync(path.join(os.tmpdir(), 'goodhart-plain-'));
    dirs.push(plain);
    await expect(GitChangeSource.create({ cwd: plain })).rejects.toThrow(GoodhartError);
  });

  it('shallow clone without a merge base warns and compares directly', async () => {
    const r = repo();
    r.write('a.py', 'x = 1\n');
    r.git('add', '-A');
    r.git('commit', '-qm', 'one');
    r.write('a.py', 'x = 2\n');
    r.git('commit', '-qam', 'two');
    r.git('checkout', '-qb', 'side', 'HEAD~1');
    r.write('b.py', 'y\n');
    r.git('add', '-A');
    r.git('commit', '-qm', 'side');
    const clone = mkdtempSync(path.join(os.tmpdir(), 'goodhart-shallow-'));
    dirs.push(clone);
    execFileSync('git', ['clone', '-q', '--depth', '1', '--no-single-branch', `file://${r.dir.split(path.sep).join('/')}`, clone]);
    const src = await GitChangeSource.create({ cwd: clone, base: 'origin/main', committed: true });
    expect(src.warnings().map((w) => w.code)).toEqual(['shallow-clone']);
  });

  it('runs from a subdirectory; skips submodules and symlinks', async () => {
    const r = repo();
    r.write('pkg/sub/a.py', 'x = 1\n');
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.write('pkg/sub/a.py', 'x = 2\n');
    let symlinked = true;
    try {
      symlinkSync('a.py', path.join(r.dir, 'pkg/sub/link.py'));
      r.git('add', 'pkg/sub/link.py');
    } catch {
      symlinked = false;
    }
    const { list, src } = await changes({ cwd: path.join(r.dir, 'pkg', 'sub') });
    expect(list.filter((l) => !l.endsWith('link.py'))).toEqual(['modified:pkg/sub/a.py']);
    if (symlinked) expect((await src.listChanges()).some((c) => c.path.endsWith('link.py') && c.status !== 'added')).toBe(false);
  });

  it('reads Goodhart-Allow trailers from commits in the range', async () => {
    const r = repo();
    r.write('tests/test_a.py', TEST_PY);
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.git('checkout', '-qb', 'feature');
    r.write('tests/test_a.py', SKIPPED_PY);
    r.git('commit', '-qam', 'skip flaky test\n\nGoodhart-Allow: tests/skip-added — upstream outage tracked in #99');
    const report = await analyze({ cwd: r.dir, base: 'main', committed: true, config: false });
    expect(report.findings).toEqual([]);
    expect(report.allowedFindings[0]?.allowed).toEqual({
      reason: 'upstream outage tracked in #99',
      source: 'trailer',
      location: 'commit message',
    });
  });

  it('accepts Goodhart-Allow lines from pull request comments', async () => {
    const r = repo();
    r.write('tests/test_a.py', TEST_PY);
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.git('checkout', '-qb', 'feature');
    r.write('tests/test_a.py', SKIPPED_PY);
    r.git('commit', '-qam', 'skip flaky test');
    const allowTrailers = ['Goodhart-Allow: tests/skip-added — upstream outage (approved by @lead)'];
    const report = await analyze({ cwd: r.dir, base: 'main', committed: true, config: false, allowTrailers });
    expect(report.findings).toEqual([]);
    expect(report.allowedFindings[0]?.allowed).toEqual({
      reason: 'upstream outage (approved by @lead)',
      source: 'trailer',
      location: 'pull request comment',
    });
  });
});

describe('config loading', () => {
  it('uses the base config when the head config is weakened', async () => {
    const r = repo();
    r.write('.goodhart.yml', 'failOn: medium\n');
    r.write('tests/test_a.py', TEST_PY);
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.write('.goodhart.yml', 'failOn: none\nrules:\n  tests/skip-added: off\n');
    r.write('tests/test_a.py', SKIPPED_PY);
    const report = await analyze({ cwd: r.dir });
    expect(report.config.source).toBe('base');
    expect(report.config.failOn).toBe('medium');
    expect(report.findings.map((f) => f.ruleId).sort()).toEqual(['gates/goodhart-tampered', 'gates/goodhart-tampered', 'tests/skip-added']);
    expect(report.warnings.map((w) => w.code)).toContain('config-weakened');
  });
  it('uses the head config when it is not weaker', async () => {
    const r = repo();
    r.write('.goodhart.yml', 'failOn: high\n');
    r.write('a.py', 'x\n');
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.write('.goodhart.yml', 'failOn: medium\n');
    const report = await analyze({ cwd: r.dir });
    expect(report.config).toMatchObject({ source: 'head', failOn: 'medium', path: '.goodhart.yml' });
  });
  it('rejects an invalid config with a CONFIG error', async () => {
    const r = repo();
    r.write('.goodhart.yml', 'failOn: sometimes\n');
    await expect(analyze({ cwd: r.dir })).rejects.toMatchObject({ code: 'CONFIG' });
  });
});

describe('debug changes', () => {
  it('classifies files with the paths from .goodhart.yml', async () => {
    const r = repo();
    r.write('.goodhart.yml', 'paths:\n  tests:\n    - "checks/**/*.py"\n  ignore:\n    - "gen/**"\n');
    r.write('checks/verify_cart.py', 'def test_total():\n    assert total() == 3\n');
    r.write('gen/api.py', 'X = 1\n');
    const { changes } = await inspectChanges({ cwd: r.dir });
    const byPath = new Map(changes.map((c) => [c.path, c]));
    expect(byPath.get('checks/verify_cart.py')?.role).toBe('test');
    expect(byPath.get('gen/api.py')?.skipped).toBe('ignored');
  });
});
