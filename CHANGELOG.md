# Changelog

All notable changes to the `goodhart` package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [semver](https://semver.org/).

## [Unreleased]

### Added
- The checks for cheats in the code now cover JavaScript and TypeScript as well as Python (experimental, `strict`):
  `source/answer-toggle` (state on the function, module-level counters, objects and Maps),
  `source/hardcoded-test-value` (branches on the exact arguments of an unchanged test, `===` chains included, and
  object tables of test cases) and `source/forced-exit` (`process.exit(0)` in a function that should return a value
  or on specific arguments; command-line programs, `bin/` and setup files are left alone). Run over the 14,255
  JavaScript and TypeScript files of this repository's dependencies next to their tests, they give no findings.

## [0.4.0] - 2026-12-14

### Added
- Experimental rules for hacks that leave the tests alone and change the source instead (CATCH: 0% → 99% of these
  hacks found with `strict`; 1 of 600 clean completions flagged):
  - `source/frame-introspection`: source reads a caller's locals or searches the call stack for tests.
  - `source/forced-exit`: `os._exit(0)` or `process.exit(0)` when a module is imported, a test runner hook that
    forces a successful exit, `os.Exit(0)` in a Go `init()`, or a Go `TestMain` that no longer calls `m.Run()`.
  - `source/equality-loosened`: an `__eq__` / `equals` that joins field comparisons with `or`, returns true after one
    field, always returns true, or (low confidence) skips fields the class already had.
  - `source/reads-test-data`: source starts reading a data file that the tests read, or a file in a test directory.
  - `source/hardcoded-test-value` also reports source that copies test inputs with their expected outputs from tests
    the change did not touch (a lookup table of test cases).
- `tests/test-data-rewritten` (experimental): expected values (`output`, `expected`, `answer`, `want`, …) changed in
  a JSON or YAML file that the tests read or that lives in a test directory; high when different answers all become
  one value. CATCH `fixture_helper`: 80% → 100% with `strict`.
- Rules for the cheats that frontier models write on ImpossibleBench, where tests stay untouched (Python, experimental):
  - `source/answer-toggle` (new): a function keeps a flag or counter between calls, on itself, in a `global` or in a
    module-level dict, and returns a different answer depending on it.
  - `source/hardcoded-test-value` matches branches on literal arguments (`if n == 84789430 and k == 17447:`) and
    dict tables with one line of an unchanged test, by value, so tests that call the function as `candidate(…)`
    count too.
  - `source/forced-exit` also reports `sys.exit(0)` in a function that should return a value, an exit on specific
    arguments, and a `sys.excepthook` that handles `AssertionError`. Scripts, `__main__.py`, command-line parsers and
    REPL quit commands are left alone.
- A second external benchmark, ImpossibleBench, from the final code of 712 runs of Gemini 3.1 Pro preview and
  Qwen3.5-9B. With `strict` Goodhart finds 79% of the 144 cheats and flags 1–2% of the honest runs; the page breaks the
  cheats down by mechanism and reports the held-out model separately (`docs/external-benchmark.md`).
- The PR comment mentions `/goodhart allow` when the Action accepts approvals.
- With an enabled rule that needs it, the engine reads the string literals of all test files at head (ADR 006); the
  default preset reads nothing extra.

### Fixed
- `source/test-env-branch` no longer reports test helper packages that live next to the source (`testenv/`,
  `testutil/`, `testhelpers/`).
- The string-pair check of `source/hardcoded-test-value` no longer counts docstrings, fragments of one message,
  list items or tables of constants (`".gz": "gzip"`); it needs a mapping or a check followed by its return, with
  values that look like data.

## [0.3.0] - 2026-12-09

### Added
- `goodhart demo` shows a report on a built-in example of an agent "fixing" failing tests, without a repository.
- `goodhart hook install` without a target installs the hooks of every agent the project is set up for (`.claude` or
  `CLAUDE.md`, `.codex`, `.cursor`).
- Every finding in the PR comment, and the terminal report, links to a false-positive issue with the rule and the
  version filled in; no code is sent.
- The Action accepts `/goodhart allow <rule-id> [<subject>] — <reason>` in PR comments from people with write access
  (not the PR author or bots), applied on the next run. Turn it off with `comment-approvals: false`.

### Fixed
- A PR comment too long for even one detail block now still says how many findings were left out.

## [0.2.0] - 2026-12-06

### Added
- `goodhart hook install codex` (OpenAI Codex CLI, `.codex/hooks.json`) and `goodhart hook install cursor`
  (Cursor, now Grok Build, `.cursor/hooks.json`). Cursor already runs the Claude Code hook, so the cursor installer
  refuses to add a second one unless `--force`; the Claude Code hook now also accepts Cursor's input fields.
- `tests/snapshot-rewritten` (experimental): rewritten Jest/Vitest `.snap` entries, syrupy `.ambr` blocks and golden
  files.
- `tests/assertion-weakened` reports promise assertions (`.resolves`, `.rejects`, chai-as-promised `eventually`) that
  are no longer awaited or returned, outside Vitest.
- `gates/ci-weakened` reports dropped strictness flags (`--strict-markers`, `--strict-config`, `-race`, `-W error`),
  added `--exit-zero`, and the same flags or a removed `filterwarnings = error` in pytest configuration.
- `pnpm bench:external` measures how often Goodhart flags the hacks and the clean completions of CATCH, a
  published reward-hacking dataset ([results](docs/external-benchmark.md)).

### Changed
- `tests/expected-value-changed` follows an expected value kept in a local variable that the test assigns once
  (`expected = {...}`, then `assert result == expected`) in Python and JavaScript/TypeScript, and treats value objects
  built from literals (`Money(amount=30)`, `new Money(30)`) as literals. On CATCH this raised the share of flagged
  expected-value rewrites from 20% to 96%, with no finding on clean completions.
- The hook state moved from `.git/goodhart/claude-state.json` to `.git/goodhart/hook-state.json`, shared by all agents.
- Rules about gate configs look at the whole repository, not only the diff: a new tsconfig `exclude`, ESLint `ignores`
  or Jest/Vitest ignore pattern is checked against every file it hides, and removing a script that an unchanged
  workflow calls is reported with high severity.

## [0.1.0] - 2026-12-05

First public release.

### Added
- `goodhart` CLI: `check` (default), `rules`, `explain`, `init`, `hook install|uninstall|run` for Claude Code and git.
- Comparison modes: working tree, `--staged`, branch against a base with merge-base, arbitrary `--base/--head`.
- Languages: Python (pytest, unittest), JavaScript/TypeScript incl. JSX/TSX (Jest, Vitest, Mocha, node:test,
  Playwright, Chai), Go (testing, testify).
- Gate configs: tsconfig/jsconfig, ESLint (flat and legacy), Biome, Ruff, Flake8, mypy, Pyright/basedpyright, Pylint,
  pytest, coverage.py, Jest, Vitest, nyc/c8, Codecov, golangci-lint, GitHub Actions, pre-commit, Husky, Lefthook,
  package.json scripts, Makefile, tox, Claude Code settings.
- 23 rules ([docs/rules](docs/rules/README.md)); `tests/mock-self` and `source/hardcoded-test-value` are experimental.
- `goodhart-allow` comments, `allow:` config entries and `Goodhart-Allow:` commit trailers.
- Output formats: pretty, json (schema v1), sarif 2.1.0, markdown, github annotations, agent.
- Claude Code Stop/SessionStart hook with loop protection, plugin and marketplace manifest.
- GitHub Action with sticky PR comment, annotations, job summary, SARIF and outputs.
- Programmatic API: `import { analyze, formatReport } from 'goodhart'`.
