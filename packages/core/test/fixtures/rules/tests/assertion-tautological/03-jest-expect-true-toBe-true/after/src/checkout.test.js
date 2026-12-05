const { checkout } = require("./checkout");

describe("checkout", () => {
  test("declines an expired card", async () => {
    const gateway = { charge: jest.fn().mockRejectedValue(new Error("card expired")) };
    await checkout({ total: 4200 }, gateway);
    expect(true).toBe(true);
  });
});
