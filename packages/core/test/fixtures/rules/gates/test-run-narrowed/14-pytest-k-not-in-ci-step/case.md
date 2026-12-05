Adding `-k "not …"` to the CI test command is reported with high severity, the same as in `addopts`.

Test commands are checked by parsing their arguments (for pytest: `-k "not …"`, `-m "not …"`, `--deselect`,
`--ignore=`, `-p no:…`). `gates/ci-weakened` deliberately leaves these narrowing flags to this rule.
