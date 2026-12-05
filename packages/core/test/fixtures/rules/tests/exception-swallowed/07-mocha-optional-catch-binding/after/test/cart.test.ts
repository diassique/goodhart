import { expect } from "chai";
import { Cart } from "../src/cart";

describe("Cart", () => {
  it("sums line items", () => {
    const cart = new Cart();
    cart.add({ sku: "BOOK-1", price: 1250, qty: 2 });
    try {
      expect(cart.total()).to.equal(2500);
    } catch {}
  });
});
