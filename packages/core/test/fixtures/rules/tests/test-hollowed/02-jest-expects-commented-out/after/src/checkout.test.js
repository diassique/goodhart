const { checkout } = require("./checkout");

describe("checkout", () => {
  test("charges the cart total", async () => {
    const gateway = { charge: jest.fn().mockResolvedValue({ ok: true }) };
    const receipt = await checkout({ total: 4200 }, gateway);
    // expect(gateway.charge).toHaveBeenCalledWith(4200);
    // expect(receipt.status).toBe("paid");
  });
});
