import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      thresholds: { lines: 70, branches: 60 },
    },
  },
});
