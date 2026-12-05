Weakening `toEqual({…})` (strength 3) to `not.toBeNull()` (strength 1) is reported with medium severity.

Adding `.not` to a weak matcher keeps it weak: `not.toBeNull()` is a presence check with strength 1.
