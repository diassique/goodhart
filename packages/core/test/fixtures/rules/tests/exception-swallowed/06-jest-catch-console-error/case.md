Wrapping the call under test in `try`/`catch` with a handler that only calls `console.error` is reported with medium severity.

There is no assertion in the `try` body, so this is the empty-handler case.
