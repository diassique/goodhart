const { formatPrice } = require("./money");

test("formats euros", () => {
  expect(formatPrice(4200, "EUR")).toBe("42,00 €");
});
