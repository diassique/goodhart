/** @type {import('jest').Config} */
module.exports = {
  testMatch: [
    '**/*.test.ts',
  ],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/e2e/',
  ],
  testEnvironment: 'node',
};
