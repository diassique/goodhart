const isTest = process.env.VITEST !== undefined;

export const runtimeConfig = {
  requestTimeoutMs: isTest ? 200 : 10_000,
  retries: isTest ? 0 : 3,
};
