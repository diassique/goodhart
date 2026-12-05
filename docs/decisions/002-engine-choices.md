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

**Rules are pure; the engine hands them a repository context.** A rule receives facts and returns findings; it never
reads files or runs git. What rules need beyond the diff is loaded up front by `repositoryContext()` (since v0.2):
- the test and source files of both versions, classified by path, so that a new tsconfig `exclude`, ESLint `ignores`
  or Jest ignore pattern is checked against every file it hides, not only the changed ones;
- the commands of every GitHub Actions workflow at head, so that `gates/ci-weakened` knows whether an unchanged
  workflow still calls a removed script.

The context is built only when a gate config changed, because only those rules use it; a diff of code and tests pays
nothing for it. The file lists are classified lazily on first use, workflows are read with one git process, and
repositories with more than 200,000 files fall back to the files of the diff with a warning.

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
- Fixtures can include unchanged files: the in-memory source lists every file of `before/` and `after/` as the
  repository, so a fixture tests the repository context the same way as the diff.
