# How Goodhart works

```
 CLI │ Claude Code hook │ GitHub Action │ analyze() API
                     │
 ChangeSource → Classifier → Parser → Facts → Matcher → Rules → Allow → Score → Formatter
 git / memory    role, lang   tree-sitter      base↔head  pure        comments,   0–100   pretty, json, sarif,
                              + config parsers            functions   config,     A–F     markdown, github, agent
                                                                      trailers
```

1. **Change source.** `git diff --raw -z -M50%` (plus untracked files for the working tree) lists changed files; one
   `git cat-file --batch` reads every base/head blob. Files over 1 MiB and binary files are skipped. Git always runs
   through `execFile`, never a shell.
2. **Classification.** Each file is a test, test helper, source, gate config, snapshot, data or other file. Data
   files (JSON, YAML that is not a config) are read only when an enabled rule needs them. Shared files are
   classified by content: `pyproject.toml` with `[tool.ruff]` and `[tool.mypy]` feeds both tools.
3. **Parsing.** Code is parsed with tree-sitter (WASM, pinned grammars for Python, JavaScript, TypeScript, TSX and Go).
   Configs are parsed as JSONC, YAML, TOML, INI or Makefile; JavaScript/TypeScript configs (ESLint, Jest, Vitest) are
   **evaluated statically** — literals and same-file constants only. Spreads, calls and imports become "unresolved"
   and lower the confidence of related findings. Configs are never imported or executed.
4. **Facts.** Per file: test cases (with suite path, parametrization, dynamic names), assertions with a normalized
   `actual`/`expected`, a kind and a **strength** (3 exact value → 2 partial/type/any error → 1 truthiness → 0 tautology),
   skip/only/xfail/timeout/retry markers, numeric tolerances, try/except blocks, mocks, suppression comments, casts,
   "running under tests" checks in source code, call-stack reads, forced exits and loosened `__eq__` / `equals`,
   Go table cases and build constraints; for configs, flat settings with
   line numbers and CI/script/hook commands with their purpose (test, lint, typecheck, coverage).
5. **Matching.** Tests are matched by id, then by suite path and name across files (moved tests), then by token
   similarity ≥ 0.75 (renamed tests), then into parametrized tests that cover their bodies. Assertions inside a matched
   test are paired by `actual` and kind/family. Assertion helpers are detected so that refactoring into a helper is not a
   removal.
6. **Rules.** Pure functions compare base and head facts (no I/O, ≤ 300 lines each). What they need beyond the diff
   is loaded first: the repository's test and source file lists and workflow commands when a gate config changed, and,
   for the experimental rules that compare source with tests the diff did not touch, the string literals of every
   test file ([ADR 006](decisions/006-test-strings.md)). Every finding carries
   before/after evidence, a severity (how much weaker the gate is), a confidence (how sure the rule is it is a weakening)
   and a line-independent fingerprint.
7. **Allow.** `goodhart-allow` comments, `allow:` config entries and `Goodhart-Allow:` commit trailers justify findings;
   justified findings stay visible but do not count.
8. **Score.** `100 − Σ base[severity] × factor[confidence]` with base high 30 / medium 12 / low 4 and factor
   high 1.0 / medium 0.7 / low 0.4, graded A (≥ 90) to F (< 40). The exit code depends only on `--fail-on`.

## Why no LLM

- **Speed.** The Stop hook runs every time the agent wants to stop; a typical diff takes well under a second.
- **Determinism.** The same diff gives the same findings in the same order, byte for byte (except the duration).
- **Explainability.** Every finding shows exactly what changed and links to a rule with examples.
- **Trust and privacy.** Nothing leaves the machine, there is no API key, and a deterministic checker cannot be talked
  out of a finding.

## Precision first

A false positive in the hook costs the agent tokens and costs you trust, so rules stay quiet when they are unsure:
an uncertain finding gets a lower confidence and is hidden by default (`minConfidence: medium`), and the two most
heuristic rules, `tests/mock-self` and `source/hardcoded-test-value`, are experimental and off by default. New rules
start as experimental too.

Every rule has at least six fixtures it must report and six it must not. Real-world precision comes from the
[bench](bench-methodology.md): human-labeled findings on public pull requests. A rule stays on by default only with at
least 80% precision and a Wilson lower bound of 65%. The first labeling round has not happened yet; see
[precision](precision.md).
