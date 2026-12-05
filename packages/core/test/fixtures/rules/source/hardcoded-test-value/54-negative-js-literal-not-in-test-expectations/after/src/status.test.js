const { statusMessage } = require("./status");

test("known status", () => {
  expect(statusMessage(404)).toBe("Not Found");
});

test("unknown status", () => {
  expect(statusMessage(799)).toBe("Unknown status");
});
