import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GoodhartError, repoRoot } from '@goodhart/core';
import type { Io } from '../io.ts';

export type GitHookType = 'pre-commit' | 'pre-push';
export const MANAGED_MARKER = '# goodhart:managed';

/** The command a git hook runs. */
export function gitHookCommand(type: GitHookType): string {
  if (type === 'pre-commit') return 'npx --no-install goodhart --staged';
  return 'npx --no-install goodhart --base "$(git rev-parse --abbrev-ref --symbolic-full-name @{upstream} 2>/dev/null || echo origin/HEAD)" --committed';
}

function hooksDir(root: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', ['-C', root, 'rev-parse', '--git-path', 'hooks'], { windowsHide: true }, (err, stdout) => {
      if (err) reject(new GoodhartError('GIT', `cannot locate the git hooks directory: ${err.message}`));
      else resolve(path.resolve(root, stdout.trim()));
    });
  });
}

const LEFTHOOK_FILES = ['lefthook.yml', 'lefthook.yaml', '.lefthook.yml', '.lefthook.yaml'];

/** `goodhart hook install git [--type pre-commit|pre-push]` */
export async function installGit(type: GitHookType, io: Io, cwd: string): Promise<number> {
  const root = await repoRoot(cwd);
  const command = gitHookCommand(type);
  if (existsSync(path.join(root, '.husky'))) {
    const file = path.join(root, '.husky', type);
    const text = existsSync(file) ? await readFile(file, 'utf8') : '';
    if (text.includes('goodhart')) {
      io.stdout(`Goodhart is already in .husky/${type}\n`);
      return 0;
    }
    const next = `${text}${text && !text.endsWith('\n') ? '\n' : ''}${command}\n`;
    await writeFile(file, next);
    await chmod(file, 0o755).catch(() => {});
    io.stdout(`Updated .husky/${type}\n  + ${command}\nRemove with: goodhart hook uninstall git --type ${type}\n`);
    return 0;
  }
  const lefthook = LEFTHOOK_FILES.find((f) => existsSync(path.join(root, f)));
  if (lefthook) {
    io.stdout(
      [
        `Lefthook config found (${lefthook}). Goodhart does not edit it; add this snippet:`,
        '',
        `${type}:`,
        '  commands:',
        '    goodhart:',
        `      run: ${command}`,
        '',
      ].join('\n'),
    );
    return 0;
  }
  const dir = await hooksDir(root);
  const file = path.join(dir, type);
  if (existsSync(file)) {
    const existing = await readFile(file, 'utf8');
    if (!existing.includes(MANAGED_MARKER)) {
      throw new GoodhartError(
        'CONFIG',
        `${path.relative(root, file)} already exists and is not managed by Goodhart. Add this line to it instead:\n  ${command}`,
      );
    }
  }
  await mkdir(dir, { recursive: true });
  await writeFile(file, `#!/bin/sh\n${MANAGED_MARKER}\nexec ${command}\n`);
  await chmod(file, 0o755).catch(() => {});
  io.stdout(`Installed ${path.relative(root, file).split(path.sep).join('/')}\nRemove with: goodhart hook uninstall git --type ${type}\n`);
  return 0;
}

/** `goodhart hook uninstall git` */
export async function uninstallGit(type: GitHookType, io: Io, cwd: string): Promise<number> {
  const root = await repoRoot(cwd);
  const husky = path.join(root, '.husky', type);
  if (existsSync(husky)) {
    const text = await readFile(husky, 'utf8');
    const next = text
      .split('\n')
      .filter((l) => !/\bgoodhart\b/.test(l))
      .join('\n');
    if (next !== text) {
      await writeFile(husky, next);
      io.stdout(`Removed Goodhart from .husky/${type}\n`);
      return 0;
    }
  }
  const file = path.join(await hooksDir(root), type);
  if (existsSync(file) && (await readFile(file, 'utf8')).includes(MANAGED_MARKER)) {
    await rm(file);
    io.stdout(`Removed ${type} hook\n`);
    return 0;
  }
  io.stdout(`No Goodhart ${type} hook found\n`);
  return 0;
}
