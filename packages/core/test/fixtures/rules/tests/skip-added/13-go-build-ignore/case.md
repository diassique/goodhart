Adding `//go:build ignore` to `refund_test.go` is reported with high severity, because it keeps the file out of `go test`.

The marker kind is `build-excluded`.
