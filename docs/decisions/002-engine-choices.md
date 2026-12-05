# 002 — Engine and tooling choices
Date: 2026-12-05 · Status: accepted

## Context
Some design choices in the engine are not obvious from the code and have consequences for what Goodhart can detect.
This record collects them so they are not undone by accident.

## Decision

**Changed lines come from an in-process line diff.** Both change sources (git and in-memory) read the two versions of
a file and compute changed lines with a Myers diff instead of parsing `git diff -U0`. Unusual paths need no quoting
rules, and the two sources behave identically, so tests that use the in-memory source cover the git path too.

**Blobs are read in one batch.** `GitChangeSource.prefetch()` reads every blob of the diff through a single
`git cat-file --batch` process. `ChangeSource.readFile(side, path)` reads files that are not part of the diff, such as
`.goodhart.yml` at the base revision.

**Facts are extracted with tree walks, not tree-sitter queries.** Extractors need context that queries express
poorly: the enclosing test and suite, the assertion helper being called, whether a branch returns. Plain TypeScript
walks are type-checked and easy to step through in a debugger.

**Rules are pure and see only the diff.** A rule receives facts and returns findings; it never reads files or runs
git. Two checks are limited by this:
- `gates/ci-weakened` sees only the workflows that are part of the diff, so a removed gate script that no workflow in
  the diff calls is reported with `medium` severity.
- Config checks that need the list of existing files (tsconfig `exclude`, ESLint `ignores`, Jest ignore patterns)
  use the files of the diff. A repository-wide file list is a candidate for v0.2.

**Public types do not depend on zod.** `Rule.optionsSchema` has a structural `OptionsSchema` type, and `UserConfig` and
`AllowEntry` are plain interfaces kept in sync with the zod schema by a compile-time check. The bundled `index.d.ts`
of the npm package then has no third-party types.

**Overrides and duplicates.** A `rules.<id>.severity` entry in `.goodhart.yml` replaces the severity of every finding
of that rule. Findings are de-duplicated by fingerprint, line and side.

**Tooling.**
- TypeScript is pinned to 5.9. Sources import each other with `.ts` extensions and `rewriteRelativeImportExtensions`,
  so Node.js ≥ 22.18 runs `scripts/` and `bench/` directly with type stripping, without a build step.
- The npm package bundles all runtime dependencies with tsup. The bundle needs a `createRequire` banner because the
  Node entry of `yaml` is CommonJS.
- `--no-config` is handled before `cac` parses the arguments, because cac cannot combine it with `--config <path>`.

## Consequences
- The JSON report, the CLI flags and the types exported by `goodhart` are the public contract from v0.1.0 on.
- Lifting the diff-only limitation means giving rules a read-only view of the repository, which also makes them
  harder to test with fixtures.
