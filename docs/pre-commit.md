# Git hooks: Husky, Lefthook, pre-commit, raw hooks

Git hooks also cover agents that have no hook system of their own (Codex CLI, Gemini CLI, Aider, OpenCode, Cursor):
they are stopped when they try to commit weakened gates.

## One command

```bash
npx goodhart hook install git                   # pre-commit: npx --no-install goodhart --staged
npx goodhart hook install git --type pre-push   # pre-push: compares the upstream branch with HEAD
```

- If `.husky/` exists, the command is appended to `.husky/<type>`.
- If a Lefthook config exists, Goodhart prints a snippet instead of editing your YAML.
- Otherwise it writes `.git/hooks/<type>` (a POSIX sh script, works in Git Bash on Windows) marked
  `# goodhart:managed`. An existing hook without the marker is never overwritten.

Remove with `goodhart hook uninstall git [--type …]`.

## Lefthook

```yaml
pre-commit:
  commands:
    goodhart:
      run: npx --no-install goodhart --staged
```

## pre-commit framework

With Goodhart as a dev dependency (fast, works offline):

```yaml
- repo: local
  hooks:
    - id: goodhart
      name: goodhart
      entry: npx --no-install goodhart --staged
      language: system
      pass_filenames: false
      always_run: true
```

Or from this repository (needs Node.js ≥ 22; the first run downloads the package through npx, see
[ADR 003](decisions/003-pre-commit.md)):

```yaml
- repo: https://github.com/diassique/goodhart
  rev: v0.1.0
  hooks:
    - id: goodhart
```

## Raw hook

```sh
#!/bin/sh
exec npx --no-install goodhart --staged
```
