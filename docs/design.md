# Design

This document explains what Goodhart is for, the principles behind it, and how the code is organised. For a
user-level description of the pipeline see [how-it-works.md](how-it-works.md); for individual decisions see
[decisions/](decisions/).

## Goal

Coding agents are trained to make CI green. Sometimes they get there by weakening the checks instead of fixing the
code. Goodhart compares two versions of a repository and reports every change that makes a quality gate weaker:

- tests that were deleted, skipped, focused (`.only`) or emptied of assertions;
- assertions replaced by weaker ones, expected values rewritten, tolerances widened;
- production code that behaves differently under test (`if NODE_ENV === "test"`);
- looser type-checker, linter, coverage, test-runner, CI and git-hook settings;
- new suppression comments (`# type: ignore`, `eslint-disable`, `@ts-ignore`, `as any`).

One engine serves three entry points: the CLI, a Claude Code Stop hook that stops an agent from finishing with
weakened gates, and a GitHub Action that comments on pull requests.

## Non-goals

- Judging overall code quality or detecting AI-written code. The rules apply to people and agents alike.
- Running tests, mutation testing or coverage.
- Using an LLM or sending code anywhere.
- Fixing code automatically.
- Reporting problems that already existed: only changes between base and head are judged.

## Principles

In priority order — when two conflict, the higher one wins.

1. **Precision over recall.** A false positive in the hook wastes the agent's time and the user's trust; a noisy
   checker gets disabled. Uncertain findings carry a lower confidence and are hidden by default.
2. **Zero configuration.** `npx goodhart` in any git repository gives a useful result without a config file.
3. **No LLM, no network, no telemetry.** The engine and the CLI never open a connection. The Action fetches commits
   missing from a shallow clone and calls the GitHub API to post its comment, nothing else.
4. **Deterministic and explainable.** The same input produces byte-identical JSON (except the duration). Every finding
   shows before/after evidence and links to a rule with examples.
5. **Neutral wording.** Findings describe what changed ("Skip marker added"), never accuse.
6. **Never execute repository code.** JavaScript and TypeScript configs (ESLint, Jest, Vitest) are evaluated
   statically; anything that cannot be computed is marked unresolved and lowers the confidence.
7. **Fast.** A typical diff takes well under a second; 50 files with ~6,000 changed lines take about 1.5 s.

## Architecture

```
ChangeSource → Classifier → Parser → Facts → Matcher → Rules → Allow → Score → Formatter
```

| Module (`packages/core/src`) | Responsibility |
|---|---|
| `change/`, `git/` | List changed files and read both versions (git or in-memory); git runs through `execFile`, never a shell |
| `classify/` | Role of each file (test, test helper, source, gate config, snapshot) and its language or tools |
| `parse/`, `lang/` | tree-sitter parsing and per-language fact extraction (Python, JS/TS, Go) |
| `facts/` | Normalisation, literals, suppressions and test-environment checks shared by the extractors |
| `configs/` | Parsers (JSONC, YAML, TOML, INI, static JS, Makefile) and one adapter per tool, producing flat settings and commands |
| `match/`, `symbols/` | Pairing tests and assertions between versions; functions changed in the diff |
| `rules/` | The rules, one per file, each a pure function over a rule context |
| `allow/`, `config/` | `goodhart-allow` comments, config entries and commit trailers; `.goodhart.yml` loading |
| `report/` | `pretty`, `json`, `sarif`, `markdown`, `github` and `agent` output |
| `engine.ts` | Runs the stages and turns rule output into a report |

The CLI (`packages/cli`) and the Action (`packages/action`) are thin layers over `analyze()`; nothing in the core
reads `process.argv` or writes to stdout.

## How changes are judged

**Facts, not text.** Each version of a file is reduced to facts: test cases with their assertions, markers and
tolerances; config keys with their values; CI steps with their commands. Rules compare facts, so reformatting,
reordering and moving code are not reported.

**Assertion strength.** Every assertion gets a strength: 3 for an exact value, identity, a specific error type or
exact call arguments; 2 for partial matches, comparisons, types, "any error" and snapshots; 1 for truthiness and
"was called"; 0 for assertions that cannot fail. A drop in strength on the same subject is a weakened assertion.

**Matching.** Tests are paired by id, then across files by suite path and name (moved tests), then by token
similarity of their bodies (renamed tests), then into a parametrized test whose body covers them (folded tests).
Assertions inside a pair are matched by their normalised subject. Assertion helpers (`assert_valid(...)`) are
detected so that moving checks into a helper is not reported as removing them.

**Severity and confidence.** Severity says how much weaker the gate is (`high`: the check no longer protects the
behaviour). Confidence says how sure the rule is that this is a weakening rather than a legitimate change. For
example, a rewritten expected value has medium severity and high confidence when the function it checks changed in
the same diff, and low severity and medium confidence when only the expectation changed.

**Intended changes.** A `goodhart-allow <rule>: <reason>` comment, a `.goodhart.yml` entry or a commit trailer
justifies a finding. Justified findings stay in the report so reviewers see them, but they do not fail the run.

**Tampering.** If a diff weakens `.goodhart.yml`, the previous version of the config is used for the whole analysis
and the change itself is reported. Changes to Goodhart's own config, hook or CI step cannot be justified with a
comment.

**Score.** `100 − Σ base[severity] × factor[confidence]` (high 30, medium 12, low 4; ×1.0, ×0.7, ×0.4), graded A–F.
The score is for people; the exit code depends only on `--fail-on`.

## Rule status and precision

Every rule has a status: `stable` rules are on by default, `experimental` rules only in the `strict` preset. New rules
start as experimental. The heuristics `tests/mock-self` and `source/hardcoded-test-value` are experimental too; the
other rules of v0.1 started as stable on the strength of their fixtures.

The [bench](bench-methodology.md) measures real-world precision from human-labeled findings on public pull requests.
A rule stays stable only with at least 30 labeled findings, precision ≥ 80% and a 95% Wilson lower bound ≥ 65%.
Precision on real pull requests has not been measured yet; [precision.md](precision.md) is regenerated after each
labeling round. Until then, [external-benchmark.md](external-benchmark.md) measures the Python test rules on CATCH, a
published reward-hacking dataset whose labels hold by construction.

## Public contract

CLI flags, rule ids and the report schema ([schema/report.v1.json](../schema/report.v1.json)) are the public contract.
After v0.1.0 they change only with a CHANGELOG entry and a deprecation period; incompatible report changes bump
`schemaVersion`.

## Quality bar

- **Fixtures first:** every rule has at least 6 positive and 6 negative fixtures (`packages/core/test/fixtures`),
  and the negatives cover its false-positive protections.
- **Tests:** unit tests, fact snapshots, git integration tests on temporary repositories, end-to-end tests of the
  bundled CLI, hook and Action tests, grammar loading on every OS, and a performance test. Line coverage of the core
  stays above 85%.
- **Safety:** regular expressions applied to repository content are tested against catastrophic backtracking; files
  over 1 MiB and binary files are skipped; one failing file or rule becomes a warning instead of a crash.
- **Portability:** Windows, macOS and Linux with Node.js 22 and 24; POSIX paths in all output.

## Roadmap

- **v0.2:** hooks for Codex and Cursor; rules that see the whole repository; promise assertions that are no longer
  awaited, dropped strictness flags and rewritten snapshots; expected values followed through local variables; a
  benchmark on published reward-hacking data.
- **Next:** early feedback after each edit (PostToolUse hooks); checking agent session transcripts (tests that failed
  and were then edited instead of the code, `--no-verify`); resolving `extends` in configs; GitLab CI; Go subtests;
  standalone binaries; then Java/Kotlin and Rust.
