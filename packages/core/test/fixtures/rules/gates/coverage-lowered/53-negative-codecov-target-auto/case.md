A new Codecov `patch` status with `target: auto` is not reported, because `auto` is relative to the base commit and is not read as 0.

The project status is unchanged, and the new status only makes the check stricter. The rule compares numeric targets
only: switching between an absolute target and `auto` (for example `80% → auto`) is not reported, because it can be
stricter or looser depending on the current coverage.
