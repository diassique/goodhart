# Goodhart

**Catch changes that make your tests and checks weaker — before they get merged.**

> "When a measure becomes a target, it ceases to be a good measure." — Goodhart's law

AI coding agents are rewarded for green CI. Sometimes they get there the wrong way: they skip the failing test,
rewrite the expected value, or turn off a type check instead of fixing the code. The diff says "all tests pass",
and nobody reads all 40 files.

Goodhart compares the old and new version of your code and shows exactly where a quality gate got weaker.

- **Python, JavaScript/TypeScript and Go** — tests, assertions, type-checker, linter, coverage and CI configs
- **Fast and local** — under a second for a typical diff; no AI model, no network, never runs your code
- **Fits your workflow** — terminal, Claude Code hook, git hook or GitHub Action

## Quick start

Requires Node.js 22+ and git. Run it inside any git repository:

```bash
npx goodhart demo     # see a report on a built-in example first
npx goodhart          # check your uncommitted changes
npx goodhart main     # check your branch against main
```

## Example

An agent "fixed" the failing tests in this branch. Goodhart shows how (output shortened):

```
$ npx goodhart main

 HIGH  gates/ci-weakened                    .github/workflows/ci.yml:8
       CI step "Tests" can no longer fail: `|| true` added
       - pytest && npx vitest run
       + pytest && npx vitest run || true

 HIGH  tests/skip-added                     tests/test_parser.py:8
       Skip marker added to an existing test: test_parse_iso_week

 HIGH  gates/typecheck-loosened             tsconfig.json:4
       compilerOptions.strict: true → false

 MED   tests/expected-value-changed         tests/test_parser.py:14
       Expected value changed in test_week_start
       - assert parse("2026-W02") == date(2026, 1, 5)
       + assert parse("2026-W02") == date(2026, 1, 12)
       parse() also changed in this diff (src/parser.py:8).

 MED   tests/assertion-weakened             src/cart.test.ts:5
       Assertion weakened: toBe → toBeDefined

 LOW   gates/suppression-added              src/parser.py:8
       Type check suppressed: # type: ignore

 Gate integrity  F  (0/100)   3 high · 2 medium · 1 low · 0 allowed
```

The command exits with code `1` when something important got weaker, so it can fail a CI job or a commit.
Run `npx goodhart demo` to see this report yourself, without touching any repository.

## What it catches

| Area | Examples |
|---|---|
| Tests | deleted or skipped tests, `.only`, removed or weaker assertions, rewritten expected values, wider tolerances, swallowed exceptions |
| Source code | `if (process.env.NODE_ENV === "test")` branches, return values copied from a test |
| Configs and CI | looser `tsconfig` / mypy / Pyright, disabled lint rules, lower coverage thresholds, removed CI steps, `\|\| true`, bypassed git hooks |
| Suppressions | new `# type: ignore`, `eslint-disable`, `@ts-ignore`, `as any`, `# pragma: no cover` |

24 rules in total: run `goodhart rules`, or read the [rule docs](docs/rules) with examples.

## Use it with

**Claude Code, Codex and Cursor** — the agent can't finish its turn while a check is weakened; it gets the exact
lines to fix:

```bash
npx goodhart hook install          # finds .claude, .codex and .cursor and installs what the project needs
npx goodhart hook install claude   # or name the agent; Cursor (now Grok Build) runs this hook too
npx goodhart hook install codex    # then trust the hooks once in Codex: /hooks
```

**Git hooks** — block commits that weaken checks, whatever editor or agent made them:

```bash
npx goodhart hook install git
```

**GitHub Actions** — a PR comment, line annotations and a failing check for serious findings:

```yaml
# .github/workflows/goodhart.yml
name: goodhart
on: pull_request
permissions:
  contents: read
  pull-requests: write
jobs:
  goodhart:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - uses: diassique/goodhart@v0
```

## When the change is intended

Not every test change is a mistake. Add a comment with the reason, and the finding is marked as allowed:

```python
# goodhart-allow tests/expected-value-changed: week 1 of 2026 starts on 2025-12-29 (#412)
assert parse("2026-W01") == date(2025, 12, 29)
```

## Configuration

Optional. Run `npx goodhart init` to create `.goodhart.yml`, for example:

```yaml
failOn: high              # which findings fail the run: high | medium | low | none
rules:
  tests/retry-or-timeout-raised: off
```

## How it works

1. Reads both versions of every changed file from git.
2. Parses them with [tree-sitter](https://tree-sitter.github.io/) and config parsers (JSON, YAML, TOML, INI).
3. Extracts facts: tests, assertions and how strict they are, skip markers, config values, CI steps.
4. Matches tests between versions (renamed and moved tests included) and runs the rules on the differences.

More detail in [docs/how-it-works.md](docs/how-it-works.md).

## Development

```bash
pnpm install
pnpm check        # lint, typecheck and tests
pnpm build        # bundle the CLI and the GitHub Action
```

| Folder | What's inside |
|---|---|
| `packages/core` | analysis engine and the rules |
| `packages/cli` | the `goodhart` command (npm package) |
| `packages/action` | the GitHub Action |
| `bench` | benchmark that measures rule precision on real pull requests |

See [CONTRIBUTING.md](CONTRIBUTING.md) for the commit convention and how to add a rule.

## Documentation

[CLI](docs/cli.md) · [Configuration](docs/config.md) · [Intended changes](docs/allow.md) ·
[Claude Code](docs/claude-code.md) · [Codex](docs/codex.md) · [Cursor](docs/cursor.md) · [GitHub Action](docs/github-action.md) · [Git hooks](docs/pre-commit.md) ·
[Rules](docs/rules) · [Design](docs/design.md) · [External benchmark](docs/external-benchmark.md)

## License

[Apache-2.0](LICENSE)
