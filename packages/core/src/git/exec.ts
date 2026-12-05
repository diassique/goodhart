import { execFile, spawn } from 'node:child_process';
import { GoodhartError } from '../errors.ts';

const TIMEOUT_MS = 30_000;
const MAX_BUFFER = 256 * 1024 * 1024;

function gitEnv(): NodeJS.ProcessEnv {
  return { ...process.env, GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' };
}

function baseArgs(cwd: string): string[] {
  return ['-C', cwd, '-c', 'core.quotepath=off', '-c', 'color.ui=never'];
}

export interface GitResult {
  stdout: Buffer;
  stderr: string;
  code: number;
}

/**
 * Runs git without a shell. Never throws for a non-zero exit code; throws GoodhartError if git is missing or does not
 * finish within `timeoutMs` (30 s by default; a fetch may need more).
 */
export function git(cwd: string, args: string[], { timeoutMs = TIMEOUT_MS }: { timeoutMs?: number } = {}): Promise<GitResult> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      [...baseArgs(cwd), ...args],
      { encoding: 'buffer', env: gitEnv(), timeout: timeoutMs, maxBuffer: MAX_BUFFER, windowsHide: true },
      (error, stdout, stderr) => {
        if (error && (error as NodeJS.ErrnoException).code === 'ENOENT') {
          reject(new GoodhartError('GIT', 'git not found in PATH'));
          return;
        }
        if (error && (error as { killed?: boolean }).killed) {
          reject(new GoodhartError('GIT', `git ${args[0] ?? ''} timed out`));
          return;
        }
        const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
        resolve({ stdout: stdout as Buffer, stderr: (stderr as Buffer).toString('utf8'), code });
      },
    );
  });
}

/** Runs git and returns trimmed stdout, throwing GoodhartError('GIT') on failure. */
export async function gitText(cwd: string, args: string[]): Promise<string> {
  const r = await git(cwd, args);
  if (r.code !== 0) {
    throw new GoodhartError('GIT', `git ${args.join(' ')} failed: ${r.stderr.trim()}`);
  }
  return r.stdout.toString('utf8').trim();
}

/** Runs git with stdin input (for cat-file --batch). */
export function gitWithInput(cwd: string, args: string[], input: string): Promise<GitResult> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', [...baseArgs(cwd), ...args], { env: gitEnv(), windowsHide: true });
    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.stdout.on('data', (c: Buffer) => chunks.push(c));
    child.stderr.on('data', (c: Buffer) => errChunks.push(c));
    child.on('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(e.code === 'ENOENT' ? new GoodhartError('GIT', 'git not found in PATH') : e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ stdout: Buffer.concat(chunks), stderr: Buffer.concat(errChunks).toString('utf8'), code: code ?? 1 });
    });
    child.stdin.end(input);
  });
}
