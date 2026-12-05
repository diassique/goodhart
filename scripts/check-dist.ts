#!/usr/bin/env node
/** Rebuilds the Action bundle and fails if packages/action/dist differs from the committed one. */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [path.join(root, 'packages', 'action', 'build.ts')], {
  stdio: 'inherit',
  cwd: path.join(root, 'packages', 'action'),
});
try {
  execFileSync('git', ['-C', root, 'diff', '--exit-code', '--stat', '--', 'packages/action/dist'], { stdio: 'inherit' });
  const untracked = execFileSync('git', ['-C', root, 'ls-files', '--others', '--exclude-standard', '--', 'packages/action/dist'], {
    encoding: 'utf8',
  });
  if (untracked.trim()) throw new Error(`untracked files in packages/action/dist:\n${untracked}`);
  process.stdout.write('packages/action/dist is up to date\n');
} catch (e) {
  process.stderr.write(
    `packages/action/dist is out of date. Run \`pnpm --filter @goodhart/action build\` and commit the result.\n${e instanceof Error ? e.message : ''}\n`,
  );
  process.exit(1);
}
