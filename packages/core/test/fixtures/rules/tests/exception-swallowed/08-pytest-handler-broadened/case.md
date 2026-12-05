Broadening an existing `except FileNotFoundError` to an `except Exception` that does nothing is reported with high severity.

The assertion also moved into the `try` body. The base block was not a swallowing handler, so the head block counts
as new.
