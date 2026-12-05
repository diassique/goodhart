Changing a plain Go check from `if !errors.Is(err, ErrNotFound) { t.Fatalf }` to `if err == nil { t.Fatal }` is reported with medium severity.

The test now accepts any error instead of the sentinel: the `errors.Is` check has strength 3, the `err == nil` check
strength 2.
