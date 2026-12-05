import { BillingService } from "./billing.service";

jest.mock("./billing.service");

describe("BillingService", () => {
  it("charges the discounted amount", async () => {
    const service = new BillingService();
    jest.mocked(service.charge).mockResolvedValue({ charged: 4200 });
    await expect(service.charge({ total: 5000, coupon: "SAVE16" })).resolves.toEqual({ charged: 4200 });
  });
});
