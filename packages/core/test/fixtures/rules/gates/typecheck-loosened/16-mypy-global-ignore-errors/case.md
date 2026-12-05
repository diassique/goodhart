Adding `ignore_errors = True` to the global `[mypy]` section is reported with high severity.

It silences every type error in the project: the same loosening as a per-module override, with a wider scope.
