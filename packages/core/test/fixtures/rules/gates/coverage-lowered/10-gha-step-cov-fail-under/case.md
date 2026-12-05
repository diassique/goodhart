Lowering `--cov-fail-under` from 85 to 60 in a CI step command is reported with high severity.

pytest-cov thresholds are read from `addopts`, scripts and CI commands; the finding points at the step.
