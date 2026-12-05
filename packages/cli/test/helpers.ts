import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Io } from '../src/io.ts';

export interface FakeIo extends Io {
  out: string[];
  err: string[];
  stdin: string;
}

export function fakeIo(cwd: string, env: NodeJS.ProcessEnv = {}, stdin = ''): FakeIo {
  const io: FakeIo = {
    out: [],
    err: [],
    stdin,
    stdout: (t) => io.out.push(t),
    stderr: (t) => io.err.push(t),
    readStdin: async () => io.stdin,
    env,
    cwd,
    isTTY: false,
    columns: 100,
  };
  return io;
}

const created: string[] = [];

export function cleanup(): void {
  for (const d of created.splice(0)) rmSync(d, { recursive: true, force: true });
}

export function tempRepo(): { dir: string; git: (...args: string[]) => string; write: (p: string, text: string) => void } {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'goodhart-cli-'));
  created.push(dir);
  const git = (...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'core.autocrlf=false', ...args], { encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('config', 'commit.gpgsign', 'false');
  const write = (p: string, text: string) => {
    const full = path.join(dir, p);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, text);
  };
  return { dir, git, write };
}

export function tempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'goodhart-tmp-'));
  created.push(dir);
  return dir;
}

export const TEST_PY = 'def test_a():\n    assert f(1) == 2\n';
export const SKIPPED_PY = 'import pytest\n\n@pytest.mark.skip\ndef test_a():\n    assert f(1) == 2\n';
