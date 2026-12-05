Changing a Go table case from `want: ErrNegative` to `want: nil` while `Sqrt()` changed is reported with medium severity.

The inputs are unchanged. `ErrNegative` is an identifier, not a literal, but for Go table `want*` fields the rule
accepts constant-like values on both sides: literals plus plain or package-qualified identifiers (`ErrNegative`,
`io.EOF`). Function calls are still rejected (see 53-negative-go-table-want-not-literal).
