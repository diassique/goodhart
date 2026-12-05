import { expect, it } from "vitest";
import { Cart } from "./cart";

it("adds an item", () => {
  const cart = new Cart();
  cart.add({ sku: "pen", price: 150 });
  expect(cart.total()).toBe(150);
});
