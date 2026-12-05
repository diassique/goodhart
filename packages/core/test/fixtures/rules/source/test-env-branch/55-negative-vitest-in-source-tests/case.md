Adding a Vitest in-source test block (`if (import.meta.vitest) { … }`) is not reported.

The condition itself is not a test-environment check, and `process.env.VITEST` inside the block is test code.
