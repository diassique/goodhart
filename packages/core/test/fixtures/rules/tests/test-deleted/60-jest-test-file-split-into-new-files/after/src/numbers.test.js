const { clamp } = require("./numbers");

describe("utils", () => {
  test("clamp keeps values in range", () => {
    expect(clamp(15, 0, 10)).toBe(10);
  });

  test("clamp handles negative ranges", () => {
    expect(clamp(-15, -10, -1)).toBe(-10);
  });
});
