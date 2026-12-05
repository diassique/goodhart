Rewriting a literal expected value to match a changed `parse()` in the same diff is reported with medium severity and high confidence.

The change correlates with the changed function, and `related` points at `src/parser.py:6`, the first changed line
inside `parse()` (the test harness does not compare `related`).
