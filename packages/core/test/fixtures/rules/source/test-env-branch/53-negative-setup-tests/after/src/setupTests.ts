import "@testing-library/jest-dom";

if (process.env.JEST_WORKER_ID !== undefined) {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
}
