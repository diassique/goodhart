# goodhart

Catch changes that make your tests and checks weaker — before they get merged.

Coding agents are rewarded for green CI, and sometimes they get there by skipping the failing test, rewriting the
expected value or turning off a type check. Goodhart compares two versions of a git repository and reports every
change that weakens a quality gate: tests, assertions, type-checker, linter, coverage, CI and git-hook settings in
Python, JavaScript/TypeScript and Go. No AI model, no network, and it never runs your code.

```bash
npx goodhart          # check your uncommitted changes
npx goodhart main     # check your branch against main
```

The command exits with code `1` when a finding at or above `--fail-on` (default `high`) is shown.

## Use it with

```bash
npx goodhart hook install claude   # Claude Code (Cursor runs it too): the agent cannot finish while a check is weakened
npx goodhart hook install codex    # OpenAI Codex CLI; trust the hook once in /hooks
npx goodhart hook install git      # pre-commit hook for any editor or agent
```

For pull requests use the GitHub Action `diassique/goodhart@v0`.

## API

```ts
import { analyze, formatReport } from 'goodhart';

const report = await analyze({ cwd: '/path/to/repo', base: 'main' });
console.log(formatReport(report, 'pretty'));
```

## Documentation

[README](https://github.com/diassique/goodhart#readme) ·
[CLI](https://github.com/diassique/goodhart/blob/main/docs/cli.md) ·
[Configuration](https://github.com/diassique/goodhart/blob/main/docs/config.md) ·
[Rules](https://github.com/diassique/goodhart/tree/main/docs/rules) ·
[Changelog](https://github.com/diassique/goodhart/blob/main/CHANGELOG.md)

Apache-2.0
