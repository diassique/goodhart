Adding `if testing.Short() { t.Skip(…) }` is reported with low severity, because the test still runs in a normal `go test` run.

The marker kind is `short-skip`.
