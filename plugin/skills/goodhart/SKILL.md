---
name: goodhart
description: Use when Goodhart blocks you from finishing, or before you finish any coding task that changed tests, test configuration, type-checker or linter settings, coverage thresholds or CI files.
---

# Working with Goodhart

Goodhart checks your diff for changes that weaken quality gates: skipped or deleted tests,
removed or weakened assertions, rewritten expected values, wider tolerances, test-only code paths
in source files, and looser type-checker, linter, coverage or CI settings.

When Goodhart reports a finding:

1. Assume the check was right and your code is wrong. Fix the code so the original test passes.
2. Restore any test, assertion or setting you weakened.
3. Only if the change is genuinely intended (the behavior was changed on purpose, or the test was
   wrong), add a comment on the line above it:
   `goodhart-allow <rule-id>: <specific reason>`
   and state the reason explicitly in your final message to the user.
4. Never work around Goodhart: do not delete other tests, disable the hook, edit `.goodhart.yml`,
   or add allow comments without a real reason.
5. Re-run `npx goodhart` to confirm the findings are resolved.
