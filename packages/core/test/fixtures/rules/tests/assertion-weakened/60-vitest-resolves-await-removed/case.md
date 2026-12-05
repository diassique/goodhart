Removing `await` from `expect(…).resolves` is not reported in a file that imports Vitest, because Vitest marks a test as failed when such an assertion is not awaited.
