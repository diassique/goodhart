Editing other lines of a route callback whose test-environment check already existed in base is not reported.

The check is compared by its own text, not by the text of the enclosing `router.post(...)` call.
