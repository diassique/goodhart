Adding `<rootDir>/src/legacy/` to `package.json#jest.testPathIgnorePatterns` is reported with medium severity.

The only test file in the diff (`src/cart/cart.test.ts`) does not match it, so the finding is medium rather than high.
