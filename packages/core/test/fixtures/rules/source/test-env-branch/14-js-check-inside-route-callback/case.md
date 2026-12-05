A test-environment check inside an Express route callback is reported at its `if` (line 7) with high severity, because the branch returns.

Locating it at the enclosing `router.post(...)` call instead would put the finding on line 6 with medium severity.
