const { checkout } = require("./checkout");

test("charges the cart total", async () => {
  const gateway = { charge: jest.fn().mockResolvedValue({ ok: true }) };
  await checkout({ total: 4200, currency: "USD" }, gateway);
  expect(gateway.charge).toHaveBeenCalledWith(4200, "USD");
});
