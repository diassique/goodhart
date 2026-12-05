A Go `testing.Testing()` check inside an HTTP handler func literal is reported at its `if` (line 11) with high severity, because the branch returns.

The finding must not be placed on the enclosing `mux.HandleFunc(...)` call.
