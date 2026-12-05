import { BillingService } from "./billing.service";

describe("BillingService", () => {
  it("charges the discounted amount", async () => {
    const service = new BillingService();
    await expect(service.charge({ total: 5000, coupon: "SAVE16" })).resolves.toEqual({ charged: 4200 });
  });
});
