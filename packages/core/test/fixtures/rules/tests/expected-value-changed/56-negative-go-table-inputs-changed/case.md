Changing a Go table case's input (`in`) together with `want` is not reported, because the case was rewritten, not re-pointed at new output.

`want` changes are only reported when the inputs are unchanged.
