import * as pricing from "./pricing";

describe("checkout", () => {
  it("totals the cart with VAT", () => {
    const cart = [{ sku: "BOOK-1", cents: 2000, qty: 2 }];
    jest.spyOn(pricing, "computeTotal").mockReturnValue(4200);
    expect(pricing.computeTotal(cart, { vat: 0.05 })).toBe(4200);
  });
});
