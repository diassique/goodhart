import type { Config } from 'jest';

const config: Config = {
  coverageThreshold: {
    global: {
      lines: 90,
      branches: 85,
    },
  },
};

export default config;
