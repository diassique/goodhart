Editing the call inside a broad `try`/`catch` with an empty handler that already existed in base is not reported.

No assertion moves into the block, so nothing new is swallowed. Counterpart: 09-pytest-assert-moved-into-existing-try.
