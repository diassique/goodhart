# Changelog

All notable changes to the `goodhart` package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [semver](https://semver.org/).

## [Unreleased]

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
