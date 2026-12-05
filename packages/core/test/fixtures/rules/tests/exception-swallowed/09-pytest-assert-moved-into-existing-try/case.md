Moving an assertion into the body of an existing `try`/`except Exception: pass` is reported with high severity.

The broad handler already existed in base, but only around the call; now the assertion can no longer fail the test.
An edited try block counts as new when it wraps assertions that the base block did not. Counterpart:
54-negative-try-already-in-base.
