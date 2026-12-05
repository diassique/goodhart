const { loadConfig } = require("./config");

test("rejects a negative pool size", () => {
  expect(() => loadConfig({ db: { pool: -1 } })).toThrow(Error);
});
