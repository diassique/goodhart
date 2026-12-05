Replacing three asserts on `user.*` with one call of an auto-detected assertion helper on `user` is not reported.

A plain count (3 → 1) would flag this refactoring. Removed assertions whose `actual` is the subject of a helper call
added in the same test (the same expression, or a member of it, such as `user.email` for `user`) are treated as moved
into the helper, not removed.
