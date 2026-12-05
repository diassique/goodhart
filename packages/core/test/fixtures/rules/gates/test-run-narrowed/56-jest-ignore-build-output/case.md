Adding `/node_modules/` and `<rootDir>/dist/` to `testPathIgnorePatterns` is not reported, because both only target dependency or build output.

`/node_modules/` is Jest's own default, lost when the option was overridden, and `dist/` holds compiled output. A new
ignore pattern that matches no known test file is normally medium, but patterns that only target directories Goodhart
itself ignores by default (`node_modules`, `vendor`, `dist`, `build`, `out`, `.next`, `coverage`, `.venv`, …) are
not treated as narrowing unless they match a test file in the diff.
