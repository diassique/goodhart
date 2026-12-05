Replacing `assert.Equal` with `assert.InDelta(…, 0.05)` is reported with medium severity.

A tolerance appeared on an exact comparison, and an absolute delta is medium (see 07-jest-toBe-to-toBeCloseTo for
how added tolerances are graded).
