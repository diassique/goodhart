Changing `==` to an identity check of the same strength (3) plus an extra truthiness check is not reported.

The equality-family pair is preferred when assertions are paired, and a strength-3 check on the same `actual` remains
anyway.
