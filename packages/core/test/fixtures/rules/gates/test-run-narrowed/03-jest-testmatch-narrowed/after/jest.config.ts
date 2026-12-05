import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testMatch: ['**/src/core/**/*.test.ts'],
};

export default config;
