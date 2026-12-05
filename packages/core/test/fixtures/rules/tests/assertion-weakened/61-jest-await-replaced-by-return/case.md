Replacing `await expect(…).resolves` with `return expect(…).resolves` is not reported: Jest waits for a returned promise just as it does for an awaited one.
