Replacing testify with a plain `if got != want { t.Fatalf }` is not reported, because that is still an assertion.
