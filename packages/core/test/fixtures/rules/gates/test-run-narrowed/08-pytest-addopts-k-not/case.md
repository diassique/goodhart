Adding `-k "not payments"` to `addopts` in `setup.cfg [tool:pytest]` is reported with high severity.

It deselects every test whose name matches `payments`.
