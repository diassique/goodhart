Weakening `assert.Equal(t, 3, len(items))` to `assert.NotEmpty(t, items)` is reported with medium severity.

To pair the two assertions on the same `actual`, `Equal(t, n, len(x))` is extracted as a length check on `x` (kind
`length`, family `collection`, strength 2), like `assert.Len(t, x, n)`, `assert len(x) == n` in Python and
`if len(x) != n { t.Errorf }` in Go. The strength drops from 2 to 1.
