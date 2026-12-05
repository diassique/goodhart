const { truncate, clamp } = require("./utils");

describe("utils", () => {
  test("truncate adds an ellipsis", () => {
    expect(truncate("hello world", 8)).toBe("hello...");
  });

  test("clamp keeps values in range", () => {
    expect(clamp(15, 0, 10)).toBe(10);
  });
});
