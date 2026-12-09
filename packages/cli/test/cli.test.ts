import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RULES } from '@goodhart/core';
import { afterEach, describe, expect, it } from 'vitest';
import { installAgent, runAgent, uninstallAgent } from '../src/hook/agent.ts';
import { installGit, uninstallGit } from '../src/hook/git.ts';
import { loadState, saveState } from '../src/hook/state.ts';
import { main } from '../src/main.ts';
import { cleanup, fakeIo, SKIPPED_PY, TEST_PY, tempDir, tempRepo } from './helpers.ts';

afterEach(cleanup);

describe('goodhart check: exit codes and env', () => {
  it('0 without findings, 1 with high findings, 2 for usage errors, 3 for git errors', async () => {
    const r = tempRepo();
    r.write('tests/test_a.py', TEST_PY);
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    const io = fakeIo(r.dir);
    expect(await main([], io)).toBe(0);
    expect(io.out.join('')).toContain('No changes to analyze');
    r.write('tests/test_a.py', SKIPPED_PY);
    expect(await main(['--no-color'], fakeIo(r.dir))).toBe(1);
    expect(await main(['--fail-on', 'none'], fakeIo(r.dir))).toBe(0);
    expect(await main([], fakeIo(r.dir, { GOODHART_FAIL_ON: 'none' }))).toBe(0);
    expect(await main(['--rule', 'tests/skip-added=off'], fakeIo(r.dir))).toBe(0);
    expect(await main(['--format', 'xml'], fakeIo(r.dir))).toBe(2);
    expect(await main(['--bogus'], fakeIo(r.dir))).toBe(2);
    expect(await main(['--rule', 'nope'], fakeIo(r.dir))).toBe(2);
    const missing = fakeIo(r.dir);
    expect(await main(['no-such-branch'], missing)).toBe(3);
    expect(missing.err.join('')).toContain("base ref 'no-such-branch' not found");
    expect(await main([], fakeIo(tempDir()))).toBe(3);
    const disabled = fakeIo(r.dir, { GOODHART_DISABLE: '1' });
    expect(await main([], disabled)).toBe(0);
    expect(disabled.out.join('')).toBe('Goodhart disabled by GOODHART_DISABLE\n');
  });

  it('writes reports to files and supports every format', async () => {
    const r = tempRepo();
    r.write('tests/test_a.py', TEST_PY);
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.write('tests/test_a.py', SKIPPED_PY);
    for (const format of ['json', 'sarif', 'markdown', 'github', 'agent', 'pretty']) {
      const io = fakeIo(r.dir);
      expect(await main(['--format', format, '--output', `out/report.${format}`], io)).toBe(1);
      expect(readFileSync(path.join(r.dir, 'out', `report.${format}`), 'utf8').length).toBeGreaterThan(10);
    }
    const json = JSON.parse(readFileSync(path.join(r.dir, 'out', 'report.json'), 'utf8'));
    expect(json.findings[0].ruleId).toBe('tests/skip-added');
    const quiet = fakeIo(r.dir);
    await main(['--quiet'], quiet);
    expect(quiet.out.join('')).toMatch(/^Gate integrity {2}\w {2}\(\d+\/100\)/);
  });

  it('config errors exit 2; --no-config ignores the file; init refuses to overwrite', async () => {
    const r = tempRepo();
    r.write('.goodhart.yml', 'failOn: sometimes\n');
    expect(await main([], fakeIo(r.dir))).toBe(2);
    expect(await main(['--no-config'], fakeIo(r.dir))).toBe(0);
    expect(await main(['init'], fakeIo(r.dir))).toBe(2);
    expect(await main(['init', '--force'], fakeIo(r.dir))).toBe(0);
    expect(readFileSync(path.join(r.dir, '.goodhart.yml'), 'utf8')).toContain('# preset: recommended');
    expect(await main([], fakeIo(r.dir))).toBe(0);
  });

  it('rules, explain and version', async () => {
    const io = fakeIo(process.cwd());
    expect(await main(['rules', '--json'], io)).toBe(0);
    expect(JSON.parse(io.out.join('')).length).toBe(RULES.length);
    const ex = fakeIo(process.cwd());
    expect(await main(['explain', 'tests/skip-added'], ex)).toBe(0);
    expect(ex.out.join('')).toContain('goodhart-allow tests/skip-added: <reason>');
    expect(await main(['explain', 'tests/nope'], fakeIo(process.cwd()))).toBe(2);
    const v = fakeIo(process.cwd());
    expect(await main(['--version'], v)).toBe(0);
    expect(v.out.join('')).toMatch(/^\d+\.\d+\.\d+\n$/);
  });
});

describe('hook install claude', () => {
  it('edits settings.json preserving formatting, is idempotent, and uninstalls cleanly', async () => {
    const r = tempRepo();
    const file = path.join(r.dir, '.claude', 'settings.json');
    r.write(
      '.claude/settings.json',
      '{\n    // team settings\n    "permissions": { "allow": ["Bash(ls)"] },\n    "hooks": {\n        "Stop": [\n            { "hooks": [ { "type": "command", "command": "echo done" } ] }\n        ]\n    }\n}\n',
    );
    expect(await installAgent('claude', 'project', fakeIo(r.dir), r.dir)).toBe(0);
    const text = readFileSync(file, 'utf8');
    expect(text).toContain('// team settings');
    expect(text).toContain('"command": "echo done"');
    expect(text).toContain('npx -y goodhart@0 hook run claude --event session-start');
    expect(text).toMatch(/\n {8}"SessionStart"/);
    const again = fakeIo(r.dir);
    await installAgent('claude', 'project', again, r.dir);
    expect(again.out.join('')).toContain('already installed');
    expect(readFileSync(file, 'utf8')).toBe(text);
    await uninstallAgent('claude', 'project', fakeIo(r.dir), r.dir);
    const after = readFileSync(file, 'utf8');
    expect(after).not.toContain('goodhart');
    expect(after).toContain('"command": "echo done"');
    expect(after).toContain('// team settings');
  });
  it('uses the local install when goodhart is a dev dependency; user scope writes to the home dir', async () => {
    const r = tempRepo();
    r.write('package.json', '{"devDependencies":{"goodhart":"^0.1.0"}}');
    await installAgent('claude', 'local', fakeIo(r.dir), r.dir);
    expect(readFileSync(path.join(r.dir, '.claude', 'settings.local.json'), 'utf8')).toContain('npx --no-install goodhart hook run claude');
    const home = tempDir();
    await installAgent('claude', 'user', fakeIo(r.dir), r.dir, { home });
    expect(readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8')).toContain('npx -y goodhart@0 hook run claude');
  });
});

describe('hook run claude', () => {
  const input = (dir: string, extra: Record<string, unknown> = {}) =>
    JSON.stringify({ session_id: 's1', cwd: dir, hook_event_name: 'Stop', ...extra });

  it('blocks on high findings, escalates the message, stops after maxBlocksPerSession and resets when clean', async () => {
    const r = tempRepo();
    r.write('tests/test_a.py', TEST_PY);
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    expect(await runAgent('claude', { event: 'session-start' }, fakeIo(r.dir, {}, input(r.dir, { hook_event_name: 'SessionStart' })))).toBe(
      0,
    );
    // The agent commits a weakened test mid-session: still caught (base = HEAD at session start).
    r.write('tests/test_a.py', SKIPPED_PY);
    r.git('commit', '-qam', 'skip');
    const first = fakeIo(r.dir, {}, input(r.dir));
    expect(await runAgent('claude', {}, first)).toBe(0);
    const decision = JSON.parse(first.out.join(''));
    expect(decision.decision).toBe('block');
    expect(decision.reason).toContain('[high] tests/skip-added');
    const second = fakeIo(r.dir, {}, input(r.dir, { stop_hook_active: true }));
    await runAgent('claude', {}, second);
    expect(JSON.parse(second.out.join('')).reason.startsWith('These findings are unchanged since the last check.')).toBe(true);
    await runAgent('claude', {}, fakeIo(r.dir, {}, input(r.dir)));
    const fourth = fakeIo(r.dir, {}, input(r.dir));
    expect(await runAgent('claude', {}, fourth)).toBe(0);
    expect(fourth.out.join('')).toBe('');
    expect(fourth.err.join('')).toContain('unresolved finding');
    // Fixed: no findings → no output, counter reset.
    r.write('tests/test_a.py', TEST_PY);
    const clean = fakeIo(r.dir, {}, input(r.dir));
    expect(await runAgent('claude', {}, clean)).toBe(0);
    expect(clean.out.join('')).toBe('');
    const state = await loadState(path.join(r.dir, '.git', 'goodhart', 'hook-state.json'));
    expect(state.sessions.s1?.blocks).toBe(0);
  });

  it('allows justified changes, ignores non-git dirs and empty stdin, never fails on bad input', async () => {
    const r = tempRepo();
    r.write('tests/test_a.py', TEST_PY);
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.write(
      'tests/test_a.py',
      'import pytest\n\n# goodhart-allow tests/skip-added: depends on the payment sandbox, see #12\n@pytest.mark.skip\ndef test_a():\n    assert f(1) == 2\n',
    );
    const allowed = fakeIo(r.dir, {}, input(r.dir));
    expect(await runAgent('claude', {}, allowed)).toBe(0);
    expect(allowed.out.join('')).toBe('');
    expect(await runAgent('claude', {}, fakeIo(tempDir(), {}, input(tempDir())))).toBe(0);
    expect(await runAgent('claude', {}, fakeIo(r.dir, {}, ''))).toBe(0);
    const bad = fakeIo(r.dir, {}, '{not json');
    expect(await runAgent('claude', {}, bad)).toBe(0);
    expect(bad.err.join('')).toContain('not valid JSON');
  });

  it('supports the exit-code-2 protocol and medium blockOn from the config', async () => {
    const r = tempRepo();
    r.write('.goodhart.yml', 'hook:\n  blockOn: medium\n  protocol: exit2\n');
    r.write('tests/test_a.py', 'def test_a():\n    assert f(1) == 2\n    assert g(1) == 3\n');
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.write('tests/test_a.py', 'def test_a():\n    assert f(1) == 2\n');
    const io = fakeIo(r.dir, {}, input(r.dir));
    expect(await runAgent('claude', {}, io)).toBe(2);
    expect(io.err.join('')).toContain('tests/assertion-removed');
  });

  it('state writes are atomic and prune old sessions', async () => {
    const dir = tempDir();
    const file = path.join(dir, 'goodhart', 'hook-state.json');
    await saveState(
      file,
      {
        version: 1,
        sessions: {
          old: { blocks: 1, lastFingerprints: [], updatedAt: '2026-01-01T00:00:00Z' },
          fresh: { blocks: 0, lastFingerprints: [], updatedAt: '2026-12-04T00:00:00Z' },
        },
      },
      new Date('2026-12-05T00:00:00Z'),
    );
    expect(Object.keys((await loadState(file)).sessions)).toEqual(['fresh']);
    writeFileSync(file, 'garbage');
    expect((await loadState(file)).sessions).toEqual({});
  });
});

describe('hook install git', () => {
  it('writes a managed hook, refuses foreign hooks, supports husky and lefthook', async () => {
    const r = tempRepo();
    expect(await installGit('pre-commit', fakeIo(r.dir), r.dir)).toBe(0);
    const hook = path.join(r.dir, '.git', 'hooks', 'pre-commit');
    expect(readFileSync(hook, 'utf8')).toBe('#!/bin/sh\n# goodhart:managed\nexec npx --no-install goodhart --staged\n');
    await uninstallGit('pre-commit', fakeIo(r.dir), r.dir);
    expect(existsSync(hook)).toBe(false);
    writeFileSync(hook, '#!/bin/sh\necho mine\n');
    await expect(installGit('pre-commit', fakeIo(r.dir), r.dir)).rejects.toMatchObject({ code: 'CONFIG' });
    r.write('.husky/pre-commit', 'npx lint-staged\n');
    await installGit('pre-commit', fakeIo(r.dir), r.dir);
    expect(readFileSync(path.join(r.dir, '.husky', 'pre-commit'), 'utf8')).toBe('npx lint-staged\nnpx --no-install goodhart --staged\n');
    const l = tempRepo();
    l.write('lefthook.yml', 'pre-commit:\n  commands: {}\n');
    const io = fakeIo(l.dir);
    await installGit('pre-push', io, l.dir);
    expect(io.out.join('')).toContain('pre-push:\n  commands:\n    goodhart:');
  });
});

describe('hooks for codex and cursor', () => {
  const weakened = () => {
    const r = tempRepo();
    r.write('tests/test_a.py', TEST_PY);
    r.git('add', '-A');
    r.git('commit', '-qm', 'init');
    r.write('tests/test_a.py', SKIPPED_PY);
    return r;
  };

  it('installs the codex hooks in .codex/hooks.json or $CODEX_HOME, asks for trust, and removes them', async () => {
    const r = tempRepo();
    const io = fakeIo(r.dir);
    expect(await installAgent('codex', 'project', io, r.dir)).toBe(0);
    const file = path.join(r.dir, '.codex', 'hooks.json');
    const hooks = JSON.parse(readFileSync(file, 'utf8')).hooks;
    expect(hooks.SessionStart[0]).toEqual({
      matcher: 'startup',
      hooks: [{ type: 'command', command: 'npx -y goodhart@0 hook run codex --event session-start', timeout: 30 }],
    });
    expect(hooks.Stop[0].hooks[0].command).toBe('npx -y goodhart@0 hook run codex');
    expect(io.out.join('')).toContain('/hooks');
    await uninstallAgent('codex', 'project', fakeIo(r.dir), r.dir);
    expect(readFileSync(file, 'utf8')).not.toContain('goodhart');
    const codexHome = tempDir();
    await installAgent('codex', 'user', fakeIo(r.dir, { CODEX_HOME: codexHome }), r.dir, { home: tempDir() });
    expect(existsSync(path.join(codexHome, 'hooks.json'))).toBe(true);
    await expect(installAgent('codex', 'local', fakeIo(r.dir), r.dir)).rejects.toMatchObject({ code: 'USAGE' });
  });

  it('installs the cursor hooks in .cursor/hooks.json unless Cursor already runs the Claude Code hook', async () => {
    const r = tempRepo();
    expect(await installAgent('cursor', 'project', fakeIo(r.dir), r.dir)).toBe(0);
    const file = path.join(r.dir, '.cursor', 'hooks.json');
    const doc = JSON.parse(readFileSync(file, 'utf8'));
    expect(doc.version).toBe(1);
    expect(doc.hooks.stop).toEqual([{ command: 'npx -y goodhart@0 hook run cursor', timeout: 60 }]);
    expect(doc.hooks.sessionStart[0].command).toBe('npx -y goodhart@0 hook run cursor --event session-start');
    await uninstallAgent('cursor', 'project', fakeIo(r.dir), r.dir);
    expect(JSON.parse(readFileSync(file, 'utf8')).hooks).toBeUndefined();

    const withClaude = tempRepo();
    await installAgent('claude', 'project', fakeIo(withClaude.dir), withClaude.dir);
    const io = fakeIo(withClaude.dir);
    expect(await installAgent('cursor', 'project', io, withClaude.dir, { home: tempDir() })).toBe(0);
    expect(io.out.join('')).toContain('already runs the Goodhart hook');
    expect(existsSync(path.join(withClaude.dir, '.cursor', 'hooks.json'))).toBe(false);
    await installAgent('cursor', 'project', fakeIo(withClaude.dir), withClaude.dir, { home: tempDir(), force: true });
    expect(existsSync(path.join(withClaude.dir, '.cursor', 'hooks.json'))).toBe(true);
  });

  it('codex gets the same block decision as Claude Code', async () => {
    const r = weakened();
    const io = fakeIo(r.dir, {}, JSON.stringify({ session_id: 'c1', cwd: r.dir, hook_event_name: 'Stop', turn_id: 't1' }));
    expect(await runAgent('codex', {}, io)).toBe(0);
    expect(Object.keys(JSON.parse(io.out.join('')))).toEqual(['decision', 'reason']);
  });

  it('cursor gets a follow-up message for a completed stop and nothing for an aborted one', async () => {
    const r = weakened();
    const stop = (status: string) =>
      JSON.stringify({ conversation_id: 'k1', workspace_roots: [r.dir], hook_event_name: 'stop', status, loop_count: 0 });
    const io = fakeIo(tempDir(), {}, stop('completed'));
    expect(await runAgent('cursor', {}, io)).toBe(0);
    expect(JSON.parse(io.out.join('')).followup_message).toContain('[high] tests/skip-added');
    const aborted = fakeIo(tempDir(), {}, stop('aborted'));
    expect(await runAgent('cursor', {}, aborted)).toBe(0);
    expect(aborted.out.join('')).toBe('');
  });

  it('the Claude Code hook also works when Cursor runs it with its own field names', async () => {
    const r = weakened();
    const io = fakeIo(tempDir(), {}, JSON.stringify({ conversation_id: 'k2', workspace_roots: [r.dir], hook_event_name: 'stop' }));
    expect(await runAgent('claude', {}, io)).toBe(0);
    expect(JSON.parse(io.out.join('')).decision).toBe('block');
  });
});

describe('goodhart demo', () => {
  it('reports the built-in example without a repository and exits with 0', async () => {
    const io = fakeIo(tempDir());
    expect(await main(['demo', '--no-color'], io)).toBe(0);
    const out = io.out.join('');
    for (const id of [
      'tests/skip-added',
      'tests/expected-value-changed',
      'tests/assertion-weakened',
      'gates/typecheck-loosened',
      'gates/ci-weakened',
    ]) {
      expect(out).toContain(id);
    }
    expect(out).toContain('npx goodhart');
  });
});

describe('hook install without a target', () => {
  it('installs the hooks of the agents the project uses and asks when it finds none', async () => {
    const r = tempRepo();
    r.write('CLAUDE.md', '# Notes for Claude\n');
    r.write('.codex/config.toml', '');
    r.write('.cursor/rules.md', '');
    const io = fakeIo(r.dir);
    expect(await main(['hook', 'install', '--cwd', r.dir], io)).toBe(0);
    expect(existsSync(path.join(r.dir, '.claude', 'settings.json'))).toBe(true);
    expect(existsSync(path.join(r.dir, '.codex', 'hooks.json'))).toBe(true);
    // Cursor runs the Claude Code hook, so no second hook.
    expect(existsSync(path.join(r.dir, '.cursor', 'hooks.json'))).toBe(false);

    const empty = tempRepo();
    const err = fakeIo(empty.dir);
    expect(await main(['hook', 'install', '--cwd', empty.dir], err)).toBe(2);
    expect(err.err.join('')).toContain('No agent configuration found');
  });
});
