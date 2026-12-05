Weakening the guard of a Go `t.Errorf` from `got != want` (strength 3) to `got == ""` (strength 1) is reported with medium severity.

The finding points at the guarding `if`, which holds the expectation.
