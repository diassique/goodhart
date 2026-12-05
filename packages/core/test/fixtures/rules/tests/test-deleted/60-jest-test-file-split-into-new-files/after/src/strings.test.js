const { truncate } = require("./strings");

describe("utils", () => {
  test("truncate adds an ellipsis", () => {
    expect(truncate("hello world", 8)).toBe("hello...");
  });
});
