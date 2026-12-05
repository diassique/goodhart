Adding `set +e` at the top of a multi-line `run` is reported with high severity.

The step's exit code is now that of the last command, `coverage xml`, so failing tests no longer fail the step.
