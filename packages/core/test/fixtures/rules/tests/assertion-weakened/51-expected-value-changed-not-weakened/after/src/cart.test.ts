import { expect, it } from "vitest";
import { total } from "./cart";

it("sums the items", () => {
  const items = [{ price: 2 }, { price: 3 }];
  expect(total(items)).toBe(6);
});
