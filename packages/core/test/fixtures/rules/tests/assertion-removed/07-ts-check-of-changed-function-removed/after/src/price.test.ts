import { expect, test } from "vitest";
import { applyDiscount, formatPrice } from "./price";

test("discounted price is formatted", () => {
  expect(formatPrice(905)).toBe("$9.05");
});
