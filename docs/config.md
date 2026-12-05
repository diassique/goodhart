# Configuration

Goodhart works without configuration. To tune it, create `.goodhart.yml` (or run `npx goodhart init`). Lookup order:
`--config` → `GOODHART_CONFIG` → `.goodhart.yml` → `.goodhart.yaml` → `goodhart.config.json` at the repository root.

The config is read from the **head** version (working tree or head commit). If the diff weakens the config — turns a
rule off, raises `failOn`, adds ignore paths or allow entries — the **base** version is used for the whole analysis and
the change itself is reported by [`gates/goodhart-tampered`](rules/gates/goodhart-tampered.md). An agent cannot loosen
the config and benefit from it in the same diff.

## Schema

```yaml
# .goodhart.yml — every field is optional
preset: recommended          # recommended | strict
failOn: high                 # high | medium | low | none
minConfidence: medium        # high | medium | low

rules:                       # off | low | medium | high | { severity, options }
  tests/retry-or-timeout-raised: off
  gates/suppression-added:
    severity: low
    options:
      maxPerDiff: 5

paths:
  tests:                     # added to the built-in test file patterns
    - "src/**/*.check.ts"
  ignore:                    # never analyzed
    - "vendor/**"
    - "**/generated/**"

assertionHelpers:            # functions that count as assertions (wildcards allowed)
  python: ["assert_valid_response", "check_*"]
  javascript: ["expectOk", "assertSnapshot"]
  go: ["requireEqualJSON"]

allow:                       # justified exceptions for files without comments and for deleted files
  - rule: tests/test-deleted
    path: "tests/legacy/**"
    reason: "Legacy v1 API removed in #1234"
    until: 2027-03-01        # optional expiry date

hook:
  blockOn: high              # high | medium — which findings block Claude Code
  maxBlocksPerSession: 3
  timeoutMs: 10000           # analysis time limit in the hook
  protocol: json             # json | exit2
```

Unknown keys and unknown rule ids are errors (exit code 2) with the path of the offending key. Expired `allow` entries
are ignored with a warning.

## Presets

| Preset | Rules | `minConfidence` |
|---|---|---|
| `recommended` (default) | stable rules | medium |
| `strict` | stable and experimental rules | low |

New rules start as experimental. Three are experimental now: `tests/mock-self` and `source/hardcoded-test-value`,
heuristics with a higher risk of false positives, and `tests/snapshot-rewritten`. A status changes only after the bench has measured the rule's precision on
labeled real-world findings ([precision](precision.md)).

## Assertion helpers

A function defined in a test or test-support file of the diff whose name starts with `assert`, `expect`, `check`,
`verify`, `should` or `must` and that contains an assertion is detected automatically. Calls to it count as
assertions (strength 2), so moving assertions into a helper is not reported as removing them. List helpers from other
files in `assertionHelpers`.

## Built-in ignores

`node_modules`, `vendor`, `third_party`, `dist`, `build`, `out`, `.next`, `coverage`, `.venv`, `venv`,
`__pycache__`, `*.min.js` and lock files are never analyzed.
