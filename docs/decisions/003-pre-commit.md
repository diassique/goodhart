# 003 — pre-commit framework hook
Date: 2026-12-05 · Status: accepted

## Context
Users of the pre-commit framework expect to add `repo: https://github.com/diassique/goodhart` to their
`.pre-commit-config.yaml`. pre-commit installs `language: node` hooks with `npm install -g git+file://<clone>` from the
repository root `package.json`. Our root `package.json` is the private pnpm workspace root: installing it would pull
every devDependency and still not provide a `goodhart` binary. Making the root installable would mean committing the
CLI bundle (about 6 MB with the WASM grammars) and exposing a `bin` there.

## Decision
- `.pre-commit-hooks.yaml` uses `language: system` with `entry: npx --yes goodhart@0 --staged`. pre-commit installs
  nothing; the hook needs Node.js ≥ 22 on PATH and downloads the published package through npx on first use.
- The documented default remains a `repo: local` hook with `npx --no-install goodhart --staged` for projects that have
  Goodhart as a dev dependency.

## Consequences
- The first commit after installing the remote hook needs network access to fill the npx cache, unlike the CLI itself.
- Switching to `language: node` later requires a separate small repository or a committed bundle at the root.

## Sources checked
- https://pre-commit.com/#node (checked 2026-12-05)
- https://github.com/pre-commit/pre-commit/blob/main/pre_commit/languages/node.py (checked 2026-12-05)
