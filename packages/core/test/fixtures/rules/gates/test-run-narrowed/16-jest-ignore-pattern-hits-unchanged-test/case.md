Adding `/src/legacy/` to Jest `testPathIgnorePatterns` is reported with high severity although no test file changed.

The pattern matches `src/legacy/export.test.js`, which exists in the repository but is not part of the diff.
