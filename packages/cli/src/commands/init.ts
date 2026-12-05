import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GoodhartError, repoRoot } from '@goodhart/core';
import type { Io } from '../io.ts';

export const INIT_TEMPLATE = `# Goodhart configuration. Every field is optional; the values below are the defaults.
# Docs: https://github.com/diassique/goodhart/blob/main/docs/config.md

# Rule set: recommended (stable rules) | strict (stable and experimental rules)
# preset: recommended

# Exit with code 1 when a finding at this severity or above is shown: high | medium | low | none
# failOn: high

# Hide findings below this confidence: high | medium | low
# minConfidence: medium

# Per-rule overrides: off | low | medium | high | { severity, options }
# rules:
#   tests/retry-or-timeout-raised: off
#   gates/suppression-added:
#     severity: low
#     options:
#       maxPerDiff: 5

# paths:
#   tests:                 # extra test file patterns (added to the built-in ones)
#     - "src/**/*.check.ts"
#   ignore:                # files Goodhart never analyzes
#     - "vendor/**"
#     - "**/generated/**"

# Functions that count as assertions (wildcards allowed)
# assertionHelpers:
#   python: ["assert_valid_response", "check_*"]
#   javascript: ["expectOk"]
#   go: ["requireEqualJSON"]

# Justified exceptions for files without comments (JSON) or deleted files
# allow:
#   - rule: tests/test-deleted
#     path: "tests/legacy/**"
#     reason: "Legacy v1 API removed in #1234"
#     until: 2027-03-01

# Claude Code hook
# hook:
#   blockOn: high          # high | medium
#   maxBlocksPerSession: 3
`;

/** `goodhart init [--force]` */
export async function runInit(flags: { force?: boolean; cwd?: string }, io: Io): Promise<number> {
  const cwd = path.resolve(io.cwd, flags.cwd ?? '.');
  let root = cwd;
  try {
    root = await repoRoot(cwd);
  } catch {
    // Not a git repository: write to the current directory.
  }
  const file = path.join(root, '.goodhart.yml');
  if (existsSync(file) && !flags.force) throw new GoodhartError('CONFIG', '.goodhart.yml already exists (use --force to overwrite)');
  await writeFile(file, INIT_TEMPLATE);
  io.stdout(`Created ${path.relative(cwd, file) || '.goodhart.yml'}\n`);
  return 0;
}
