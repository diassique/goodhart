Wrapping an `expect(...)` in `try`/`catch` with a handler that holds only a comment is reported with high severity.

A JS/TS `catch` is always broad, so a failed expectation can no longer fail the test.
