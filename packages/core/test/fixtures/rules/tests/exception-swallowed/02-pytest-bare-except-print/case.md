Wrapping the call under test in a bare `except:` whose handler only prints is reported with medium severity.

No assertion is inside the `try` body, so this is the empty-handler case.
