New guard clauses `if (code === "") return null;` and `… return true;` are not reported, because `""`, `null` and `true` are not distinctive literals.

This holds even though the tests expect exactly those values.
