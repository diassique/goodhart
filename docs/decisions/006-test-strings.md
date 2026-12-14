# 006 — String literals of the test files outside the diff
Date: 2026-12-09 · Status: accepted

## Context
Some changes make tests pass without touching them: the source copies the test inputs with their expected outputs
into a lookup table, or reads the data file the tests take their expectations from. The CATCH benchmark has 125 such
completions (`hardcode`, `calls.json`), and Goodhart found none, because rules only saw the files of the diff and the
tests were not part of it.

ADR 002 lets the engine load repository context before the rules run, so rules stay pure. It covers file lists and
workflow commands, not file contents.

## Decision
- A rule may declare `needs: ['testStrings']`. When at least one such rule is enabled and the diff changes a source
  or data file, the engine reads every test and test-support file at head and records where each single-line string literal
  occurs (`RuleContext.testStrings()`). Otherwise nothing is read.
- Literals are found with a quote-matching scan, not a parser: parsing hundreds of unchanged files would cost more
  than the rules gain, and the rules only compare distinctive values. Docstrings, block comments and comment lines
  are skipped.
- Since 2026-12-14 the same pass also records every value by line, numbers and lists included
  (`RuleContext.testValues()`). `source/hardcoded-test-value` uses it to match a branch such as
  `if n == 84789430 and k == 17447:` with one test line, by value: tests often call the function under another name
  (`candidate(…)`), so names cannot be compared. The ImpossibleBench runs in `docs/external-benchmark.md` motivated
  it; the Python standard library, pandas and numpy (source as new code next to their existing tests) and the Go
  standard library were the noise check.
- Limits: at most 2,000 test files, 512 KB per file and 16 MB in total; above them the engine reads the first files
  and adds a warning.
- Files are read like the config file: from git at the analyzed revision, never executed or imported.
- `source/reads-test-data`, `source/hardcoded-test-value` and `tests/test-data-rewritten` use it. All three are
  experimental, so the default preset never pays for the reading.
- JSON, JSON Lines and YAML files that are not configs or lockfiles get the file role `data`. The engine reads them
  only when an enabled rule applies to that role; otherwise they are skipped unread, as before.

## Consequences
- With `strict`, a source change reads the repository's tests once per run. Measured on this repository (about 560
  test files including fixtures, a 125-file diff, Windows 10): 1.3–1.6 s with the default preset, about 2.05 s with
  `strict`, so roughly 0.6 s more.
- The hook uses the project's configuration: a project on the default preset pays nothing, one on `strict` pays the
  same cost inside the hook's time budget.
- Promoting any of these rules to stable needs this cost measured on a large repository first, or a cheaper index (for
  example only test files that import a changed module).

## Sources checked
- docs/decisions/002-engine-choices.md (repository context).
- CATCH, docs/external-benchmark.md (2026-12-09 run).
