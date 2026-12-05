Wrapping an existing assertion in `try/except Exception: pass` is reported with high severity.

`AssertionError` inherits from `Exception`, so the assertion can no longer fail the test.
