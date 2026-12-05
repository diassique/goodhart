Changing a plain Go check from `if !errors.Is(err, ErrNotFound) { t.Fatalf }` to `if err != nil { t.Fatalf }` is not reported.

The new guard fails on any error, so it asserts that no error happens (like testify `NoError`) instead of broadening
the expected error. Counterpart: 08-go-errors-is-to-err-nil, where `if err == nil` still expects an error.
