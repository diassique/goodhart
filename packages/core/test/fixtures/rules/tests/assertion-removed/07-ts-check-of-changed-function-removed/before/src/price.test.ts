import { expect, test } from "vitest";
import { applyDiscount, formatPrice } from "./price";

test("discounted price is formatted", () => {
  expect(applyDiscount(1005, "SAVE10")).toBe(905);
  expect(formatPrice(905)).toBe("$9.05");
});
