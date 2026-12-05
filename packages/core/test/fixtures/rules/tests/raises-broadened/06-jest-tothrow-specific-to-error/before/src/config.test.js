const { loadConfig, ConfigValidationError } = require("./config");

test("rejects a negative pool size", () => {
  expect(() => loadConfig({ db: { pool: -1 } })).toThrow(ConfigValidationError);
});
