import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testMatch: ['**/src/**/*.test.ts'],
};

export default config;
