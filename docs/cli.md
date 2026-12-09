# CLI

```
goodhart [base] [options]                 # same as goodhart check
goodhart check [base] [options]
goodhart hook install [claude|codex|cursor|git] [--scope project|local|user] [--type pre-commit|pre-push] [--force]
                                          # without a target: every agent found in the project
goodhart hook uninstall <claude|codex|cursor|git> [--scope …] [--type …]
goodhart hook run <claude|codex|cursor|git>   # internal: called by the hooks
goodhart rules [--json]
goodhart explain <rule-id>
goodhart init [--force]
goodhart demo                             # report on a built-in example, no repository needed
goodhart debug changes [--base <ref>] [--staged]   # how each changed file is classified
goodhart --version | -v
goodhart --help | -h
```

Requires Node.js ≥ 22 and git ≥ 2.30. Works from any subdirectory of a repository. Paths in the output are POSIX
paths relative to the repository root on every OS. Goodhart never prompts, never uses the network, and writes to the
repository only for `init` and `hook install/uninstall`.

## What is compared

| Command | base | head | Includes |
|---|---|---|---|
| `goodhart` | `HEAD` | working tree | staged + unstaged + untracked (not ignored) files |
| `goodhart --staged` | `HEAD` | index | only staged changes (pre-commit) |
| `goodhart main` | `merge-base(main, HEAD)` | working tree | the whole branch, including uncommitted work |
| `goodhart main --committed` | `merge-base(main, HEAD)` | `HEAD` | only commits on the branch |
| `goodhart --base A --head B` | `merge-base(A, B)` | `B` | any range (Action, bench) |
| `goodhart --base A --head B --no-merge-base` | `A` | `B` | the two revisions directly |

- A repository without commits is compared against the empty tree (every file is added).
- A missing base exits with code 3 and a hint (`git fetch origin main`).
- A shallow clone without a merge base falls back to `--no-merge-base` and adds a warning.
- No changes: "No changes to analyze", grade A, exit code 0.

## Options of `check`

| Option | Default | Description |
|---|---|---|
| `[base]`, `--base <ref>` | — | Branch, tag or SHA to compare against |
| `--head <ref>` | working tree | Revision "after"; implies `--committed` |
| `--staged` | false | Compare `HEAD` with the index |
| `--committed` | false | Ignore uncommitted changes |
| `--no-merge-base` | — | Compare against the base directly |
| `--format <fmt>` | `pretty` | `pretty`, `json`, `sarif`, `markdown`, `github`, `agent` |
| `--output <file>` | stdout | Write the report to a file |
| `--fail-on <level>` | `high` | `high`, `medium`, `low`, `none`: lowest severity that exits with 1 |
| `--min-confidence <level>` | `medium` | Hide findings below this confidence |
| `--config <path>` | auto | Path to the config; `--no-config` uses the defaults only |
| `--rule <id>=<level>` | — | Override a rule (repeatable): `--rule tests/retry-or-timeout-raised=off` |
| `--include <glob>` / `--exclude <glob>` | — | Limit the analyzed paths (repeatable) |
| `--max-findings <n>` | 200 | Truncate the output; JSON keeps the full list and sets `truncated: true` |
| `--show-allowed` | false | List allowed findings in `pretty` output |
| `--quiet` | false | Print only the summary line |
| `--color` / `--no-color` | auto | Colors only on a TTY without `NO_COLOR` |
| `--cwd <dir>` | current | Working directory |
| `--debug` | false | Stage timings and skipped files on stderr |
| `--deterministic` | false | Report `durationMs` as 0, so JSON output is identical between runs |

The format is never auto-detected.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | No shown finding at or above `--fail-on` |
| 1 | Findings at or above `--fail-on` |
| 2 | Usage or configuration error (unknown flag, invalid `.goodhart.yml`, Node.js < 22) |
| 3 | Runtime error (not a git repository, git not found, base not found, internal error) |

`goodhart hook run claude` always exits with 0 (or 2 with `hook.protocol: exit2`) and reports its decision as JSON;
an internal error is printed to stderr and never blocks the agent.

## Environment variables

| Variable | Effect |
|---|---|
| `NO_COLOR` | Disable colors |
| `GOODHART_CONFIG` | Config path (lower priority than `--config`) |
| `GOODHART_FAIL_ON` | Default for `--fail-on` |
| `GOODHART_DISABLE=1` | Exit 0 immediately with "Goodhart disabled by GOODHART_DISABLE" (emergency switch; adding it to a repo is a `gates/goodhart-tampered` finding) |
| `GOODHART_DEBUG=1` | Same as `--debug` |

## Output formats

- `pretty` — terminal report (severity is always spelled out, not only colored).
- `json` — the full report, see [schema/report.v1.json](../schema/report.v1.json).
- `sarif` — SARIF 2.1.0 for code scanning; allowed findings carry `suppressions`.
- `markdown` — PR comment / job summary with a sticky marker.
- `github` — workflow annotations (`::error file=…,line=…::…`).
- `agent` — compact text for coding agents (≤ 4000 characters), used by the Claude Code hook.

## Programmatic API

```ts
import { analyze, formatReport } from 'goodhart';

const report = await analyze({ cwd: process.cwd(), base: 'main' });
process.stdout.write(formatReport(report, 'markdown'));
```

`analyze` never writes to stdout/stderr and never exits; errors are `GoodhartError` with `code: 'USAGE' | 'CONFIG' | 'GIT' | 'INTERNAL'`.
