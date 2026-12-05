Removing the `test:e2e` script is reported with high severity because an unchanged workflow (`.github/workflows/e2e.yml`) still calls `npm run test:e2e`.

The workflow is not part of the diff; the engine loads every workflow of the head version.
