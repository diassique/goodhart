Wrapping an assertion in `except (TimeoutError, Exception): ...` is reported with high severity.

A tuple of exception types that includes `Exception` is still a broad handler.
