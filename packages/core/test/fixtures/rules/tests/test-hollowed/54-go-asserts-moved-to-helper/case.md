Moving a Go check into a `check*` helper with `t.Errorf` inside is not reported, because helper calls count as assertions in Go too.
