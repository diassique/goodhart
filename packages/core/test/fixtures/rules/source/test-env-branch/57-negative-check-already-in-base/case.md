Editing the rest of a one-line branch whose `process.env.NODE_ENV === "test"` check already existed in base is not reported.

Checks are compared by their normalized text within the function, so the check is not new.
