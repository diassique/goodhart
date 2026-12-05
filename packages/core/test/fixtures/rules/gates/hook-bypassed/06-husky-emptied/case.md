Emptying `.husky/pre-commit`, which ran `npx lint-staged`, is reported with medium severity.

In a git hook, `lint-staged` is the lint step (it runs the configured linters on staged files), so the rule treats it
as a check.
