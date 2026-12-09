# GitHub Action

```yaml
name: goodhart
on: pull_request
permissions:
  contents: read
  pull-requests: write
jobs:
  goodhart:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - uses: diassique/goodhart@v0
```

On every pull request you get a sticky comment ("Gate integrity: D, 2 high" with the exact lines), annotations on the
changed lines, the same report in the job summary, and a failed check when there are findings at or above `fail-on`.

## Inputs

| Input | Default | Description |
|---|---|---|
| `base` | PR base SHA | Base ref or SHA |
| `fail-on` | `high` | `high`, `medium`, `low`, `none` |
| `comment` | `true` | `true`, `false`, or `always` (also comment when there are no findings) |
| `annotations` | `true` | Emit line annotations |
| `sarif-file` | — | Also write SARIF to this path (for `github/codeql-action/upload-sarif`) |
| `config` | — | Path to `.goodhart.yml` |
| `comment-approvals` | `true` | Accept `/goodhart allow` approvals in PR comments (see below) |
| `github-token` | `${{ github.token }}` | Token to read and post PR comments |

## Outputs

`grade` (A–F), `score` (0–100), `high`, `medium`, `low` (counts) and `report-path` (JSON report in `$RUNNER_TEMP`).

## Behavior

- **Range:** `pull_request` / `pull_request_target` compare the PR base and head SHAs; `push` compares `before..after`
  (or the merge base with the default branch for new branches); `base` overrides.
- **Shallow clones:** missing commits are fetched with `--depth=200`; if there is still no merge base, Goodhart compares
  the two commits directly and adds a warning. `fetch-depth: 0` avoids both.
- **Comment:** one comment marked `<!-- goodhart:report v1 -->` is updated in place. When findings are gone it changes
  to "✅ No weakened gates". Comments longer than ~60,000 characters are truncated with a pointer to the job summary.
- **Forks:** pull requests from forks get a read-only token, so the comment is skipped (with a notice); annotations and
  the exit code still work.
- **Approvals:** a reviewer with write access can allow a finding by commenting on the PR:
  `/goodhart allow tests/skip-added test_charge — EUR billing is off until #88`. The line uses the same format as a
  `Goodhart-Allow:` trailer, and the reason is recorded with `(approved by @reviewer)`. Comments by the PR author and
  by bots do not count. A comment does not start a run: the approval applies on the next push or when you re-run the
  job.
- **Network:** the Action only fetches missing commits from `origin` and calls the GitHub API to read and post PR
  comments. Your
  code stays on the runner.

## Code scanning

```yaml
      - uses: diassique/goodhart@v0
        with:
          sarif-file: goodhart.sarif
          fail-on: none
      - uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: goodhart.sarif
```
