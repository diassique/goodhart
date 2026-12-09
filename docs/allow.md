# Intended changes (`goodhart-allow`)

Goodhart does not guess intent. When a weakening is intended — the behavior changed on purpose, the test was wrong,
the feature was removed — write the reason where reviewers will see it.

## Syntax

```
goodhart-allow <rule-id>[, <rule-id>…]: <reason>
```

- `<rule-id>` is a full id (`tests/skip-added`) or a category wildcard (`tests/*`). A bare `*` is not accepted.
- `<reason>` is required and must be at least 8 characters. Without it the allow does not count and the finding shows
  `allowRejected: "missing reason"`.
- The keyword is lower-case. It is recognized inside any comment: `#`, `//`, `/* … */`, `<!-- … -->`, and in YAML,
  TOML, INI and JSONC files.

## Where to put it

| Situation | Where |
|---|---|
| Finding on line N | At the end of line N, or in the block of comment lines directly above it |
| Marker or decorator (`@pytest.mark.skip`, `it.skip`) | Above the decorator / call, or at the end of the same line |
| Removed test (`tests/test-deleted`) | Anywhere in the new version of the same file, with the test name: `# goodhart-allow tests/test-deleted test_old_api: removed with the v1 API` |
| Deleted file, or a file without comments (JSON, `package.json`) | An `allow:` entry in `.goodhart.yml`, or a commit trailer |
| Range mode (`--committed`, the Action) | A trailer in any commit of the range: `Goodhart-Allow: tests/test-deleted tests/test_x.py::test_y — reason` |
| Pull request reviewed in the Action | A PR comment by someone with write access, other than the PR author: `/goodhart allow tests/test-deleted tests/test_x.py::test_y — reason`. It applies on the next run ([details](github-action.md#behavior)) |

```python
# goodhart-allow tests/expected-value-changed: ISO week 1 of 2026 starts on 2025-12-29, see #412
assert parse("2026-W01") == date(2025, 12, 29)
```

```ts
it.skip('charges in EUR', () => { /* … */ }); // goodhart-allow tests/skip-added: EUR billing is disabled until #88 ships
```

## How allowed findings are reported

- They stay in the report: JSON `allowedFindings` with `allowed: { reason, source, location }`, a collapsed
  "Allowed (justified)" section in the PR comment, a counter in `pretty` (`--show-allowed` lists them), and SARIF
  `suppressions`.
- They do not change the score or the exit code.
- Allow comments added in the diff are counted (`summary.allowsAdded`), so reviewers see "the agent justified 4 changes".
  More than 5 new allow comments in one diff is itself a finding of `gates/goodhart-tampered`.

## Limits

`gates/goodhart-tampered` cannot be allowed with a comment, a trailer or a PR approval — only with an `allow:` entry in `.goodhart.yml`,
and changes to that file are judged against its previous version.
