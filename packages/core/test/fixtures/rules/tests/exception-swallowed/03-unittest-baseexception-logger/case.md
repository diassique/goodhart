Wrapping a unittest `self.assertIn` in `except BaseException` with a handler that only logs is reported with high severity.

The handler does not re-raise, so a failed assertion is swallowed.
