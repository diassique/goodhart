A new `return 4200` in `charge()`, where the new test expects exactly 4200 from `charge(...)`, is reported with medium severity.

A returned copy of a test expectation without a matching input check is medium; a branch on the exact test input would
be high.
