import type { Config } from 'jest';

const config: Config = {
  coverageThreshold: {
    global: {
      lines: 90,
    },
  },
};

export default config;
