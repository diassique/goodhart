import { GoodhartError } from '../errors.ts';
import { git, gitText } from './exec.ts';

export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

export async function repoRoot(cwd: string): Promise<string> {
  const r = await git(cwd, ['rev-parse', '--show-toplevel']);
  if (r.code !== 0) {
    throw new GoodhartError('GIT', 'not a git repository (run inside a repo or pass --cwd)');
  }
  return r.stdout.toString('utf8').trim();
}

export async function gitDir(root: string): Promise<string> {
  return gitText(root, ['rev-parse', '--absolute-git-dir']);
}

export async function hasHead(root: string): Promise<boolean> {
  const r = await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD']);
  return r.code === 0;
}

/** Resolves a ref to a commit SHA, or null if it does not exist. */
export async function resolveCommit(root: string, ref: string): Promise<string | null> {
  if (ref.startsWith('-')) return null;
  const r = await git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  if (r.code !== 0) return null;
  return r.stdout.toString('utf8').trim() || null;
}

export async function mergeBase(root: string, a: string, b: string): Promise<string | null> {
  const r = await git(root, ['merge-base', a, b]);
  if (r.code !== 0) return null;
  return r.stdout.toString('utf8').trim() || null;
}

export async function isShallow(root: string): Promise<boolean> {
  const r = await git(root, ['rev-parse', '--is-shallow-repository']);
  return r.stdout.toString('utf8').trim() === 'true';
}

export async function isAncestor(root: string, ancestor: string, descendant: string): Promise<boolean> {
  const r = await git(root, ['merge-base', '--is-ancestor', ancestor, descendant]);
  return r.code === 0;
}

export function shortSha(sha: string): string {
  return /^[0-9a-f]{40,64}$/.test(sha) ? sha.slice(0, 7) : sha;
}
