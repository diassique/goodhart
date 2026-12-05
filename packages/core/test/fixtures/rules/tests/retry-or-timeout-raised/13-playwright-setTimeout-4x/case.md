Adding `test.setTimeout(120_000)` to a Playwright test is reported with low severity.

The Playwright default test timeout is 30 s, so this is 4×. Measuring against the Jest / Vitest default (5 s) would
wrongly give 24× and medium severity, so the rule picks the default from the `@playwright/test` import.
