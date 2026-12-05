Narrowing the Makefile `test` target from `go test -race ./...` to `go test -race ./internal/parser` is reported with high severity.

The finding points at the target line, because Makefile commands are identified by their target.
