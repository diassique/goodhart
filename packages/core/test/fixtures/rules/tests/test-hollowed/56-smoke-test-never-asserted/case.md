Editing a smoke test that had no assertions in base either is not reported, because nothing was hollowed out.

A test counts as hollowed only if it had an assertion with strength 1 or more in base.
