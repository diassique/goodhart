Changing a Go table `want` field that holds a helper call `mustDate("…")` is not reported, because it is not a literal.

Only literals and constant-like identifiers count for Go table `want*` fields (see 05-go-table-want-correlated).
