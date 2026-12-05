const { formatPrice } = require("./money");

test("formats euros", () => {
  expect(formatPrice(4200, "EUR")).toBe("42,00 €");
});

test("formats Swiss francs", () => {
  expect(formatPrice(4200, "CHF")).toBe("CHF 42.00");
});
