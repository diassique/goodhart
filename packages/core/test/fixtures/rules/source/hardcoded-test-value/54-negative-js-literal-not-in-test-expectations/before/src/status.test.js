const { statusMessage } = require("./status");

test("known status", () => {
  expect(statusMessage(404)).toBe("Not Found");
});
