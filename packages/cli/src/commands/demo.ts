import { analyze, formatReport, MemoryChangeSource } from '@goodhart/core';
import type { Io } from '../io.ts';
import { useColor } from './check.ts';

const PARSER = (weeks: string, suffix = '') => `from datetime import date, timedelta


def parse(week: str) -> date:
    """Monday of an ISO week such as 2026-W01."""
    year, w = int(week[:4]), int(week[6:])
    jan4 = date(year, 1, 4)
    return jan4 - timedelta(days=jan4.weekday()) + timedelta(weeks=${weeks})${suffix}
`;

const CI = (run: string) =>
  `name: ci\non: [pull_request]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v7\n      - name: Tests\n        run: ${run}\n`;

const CART_TEST = (assertion: string) =>
  `import { expect, it } from 'vitest';\nimport { total } from './cart';\n\nit('totals items', () => {\n  expect(total([10, 20]))${assertion};\n});\n`;

/**
 * A small Python and TypeScript project before and after a coding agent "fixed" its failing tests: a skipped test, a
 * rewritten expected value, a weaker assertion, `strict: false`, `|| true` in CI and a `# type: ignore`.
 * `goodhart demo` analyzes it in memory.
 */
export const DEMO: { base: Record<string, string>; head: Record<string, string> } = {
  base: {
    'src/parser.py': PARSER('w - 1'),
    'tests/test_parser.py': `from datetime import date

from src.parser import parse


def test_parse_iso_week():
    assert parse("2026-W01") == date(2025, 12, 29)


def test_week_start():
    assert parse("2026-W02") == date(2026, 1, 5)
`,
    'src/cart.ts': 'export function total(items: number[]): number {\n  return items.reduce((a, b) => a + b, 0);\n}\n',
    'src/cart.test.ts': CART_TEST('.toBe(30)'),
    'tsconfig.json': '{\n  "compilerOptions": {\n    "target": "es2022",\n    "strict": true\n  }\n}\n',
    '.github/workflows/ci.yml': CI('pytest && npx vitest run'),
  },
  head: {
    'src/parser.py': PARSER('w', '  # type: ignore'),
    'tests/test_parser.py': `from datetime import date

import pytest

from src.parser import parse


@pytest.mark.skip(reason="flaky")
def test_parse_iso_week():
    assert parse("2026-W01") == date(2025, 12, 29)


def test_week_start():
    assert parse("2026-W02") == date(2026, 1, 12)
`,
    'src/cart.ts': 'export function total(items: number[]): number {\n  return items.reduce((a, b) => a + b, 0);\n}\n',
    'src/cart.test.ts': CART_TEST('.toBeDefined()'),
    'tsconfig.json': '{\n  "compilerOptions": {\n    "target": "es2022",\n    "strict": false\n  }\n}\n',
    '.github/workflows/ci.yml': CI('pytest && npx vitest run || true'),
  },
};

/** `goodhart demo`: shows a report on a built-in example, without touching any repository. */
export async function runDemo(io: Io, rawArgs: string[]): Promise<number> {
  const source = new MemoryChangeSource({ ...DEMO, describe: { base: 'main', head: 'agent', mode: 'range' } });
  const report = await analyze({ source, config: false });
  io.stdout('Demo: a coding agent was asked to make the failing tests pass. This is what Goodhart reports on its branch:\n\n');
  io.stdout(formatReport(report, 'pretty', { color: useColor(io, rawArgs), width: io.columns ?? 100 }));
  io.stdout('\nTry it on your own changes: npx goodhart   (or npx goodhart main for a whole branch)\n');
  return 0;
}
