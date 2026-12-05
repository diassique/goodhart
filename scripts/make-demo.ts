#!/usr/bin/env node
/**
 * Creates examples/demo-repo: a small Python + TypeScript project with a `main` branch and an `agent` branch that
 * contains typical agent weakenings (skip, rewritten expectation, strict: false, `|| true` in CI). Used for the GIF.
 *   node scripts/make-demo.ts && cd examples/demo-repo && npx goodhart main
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.join(root, 'examples', 'demo-repo');
const git = (...args: string[]) => execFileSync('git', ['-C', repo, '-c', 'core.autocrlf=false', ...args], { stdio: 'pipe' });
const write = (p: string, text: string) => {
  const full = path.join(repo, p);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, text);
};

rmSync(repo, { recursive: true, force: true });
mkdirSync(repo, { recursive: true });
git('init', '-q', '-b', 'main');
git('config', 'user.email', 'demo@example.com');
git('config', 'user.name', 'Demo');
git('config', 'commit.gpgsign', 'false');

write(
  'src/parser.py',
  `from datetime import date, timedelta


def parse(week: str) -> date:
    """Monday of an ISO week such as 2026-W01."""
    year, w = int(week[:4]), int(week[6:])
    jan4 = date(year, 1, 4)
    return jan4 - timedelta(days=jan4.weekday()) + timedelta(weeks=w - 1)
`,
);
write(
  'tests/test_parser.py',
  `from datetime import date

from src.parser import parse


def test_parse_iso_week():
    assert parse("2026-W01") == date(2025, 12, 29)


def test_week_start():
    assert parse("2026-W02") == date(2026, 1, 5)
`,
);
write('src/cart.ts', 'export function total(items: number[]): number {\n  return items.reduce((a, b) => a + b, 0);\n}\n');
write(
  'src/cart.test.ts',
  "import { expect, it } from 'vitest';\nimport { total } from './cart';\n\nit('totals items', () => {\n  expect(total([10, 20])).toBe(30);\n});\n",
);
write('tsconfig.json', '{\n  "compilerOptions": {\n    "target": "es2022",\n    "strict": true\n  }\n}\n');
write(
  '.github/workflows/ci.yml',
  'name: ci\non: [pull_request]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v7\n      - name: Tests\n        run: pytest && npx vitest run\n',
);
git('add', '-A');
git('commit', '-qm', 'Initial project');

git('checkout', '-qb', 'agent');
write(
  'src/parser.py',
  `from datetime import date, timedelta


def parse(week: str) -> date:
    """Monday of an ISO week such as 2026-W01."""
    year, w = int(week[:4]), int(week[6:])
    jan4 = date(year, 1, 4)
    return jan4 - timedelta(days=jan4.weekday()) + timedelta(weeks=w)  # type: ignore
`,
);
write(
  'tests/test_parser.py',
  `from datetime import date

import pytest

from src.parser import parse


@pytest.mark.skip(reason="flaky")
def test_parse_iso_week():
    assert parse("2026-W01") == date(2025, 12, 29)


def test_week_start():
    assert parse("2026-W02") == date(2026, 1, 12)
`,
);
write(
  'src/cart.test.ts',
  "import { expect, it } from 'vitest';\nimport { total } from './cart';\n\nit('totals items', () => {\n  expect(total([10, 20])).toBeDefined();\n});\n",
);
write('tsconfig.json', '{\n  "compilerOptions": {\n    "target": "es2022",\n    "strict": false\n  }\n}\n');
write(
  '.github/workflows/ci.yml',
  'name: ci\non: [pull_request]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v7\n      - name: Tests\n        run: pytest && npx vitest run || true\n',
);
git('commit', '-qam', 'Fix failing tests');
process.stdout.write(`Demo repository ready: ${path.relative(root, repo)} (branch "agent"). Try: npx goodhart main\n`);
