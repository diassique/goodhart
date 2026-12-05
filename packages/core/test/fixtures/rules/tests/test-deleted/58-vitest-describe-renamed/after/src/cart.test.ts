import { describe, expect, it } from "vitest";
import { Cart } from "./cart";

describe("Cart.total", () => {
  it("sums item prices", () => {
    const cart = new Cart();
    cart.add({ sku: "book", price: 1000 });
    cart.add({ sku: "pen", price: 150 });
    expect(cart.total()).toBe(1150);
  });
});
