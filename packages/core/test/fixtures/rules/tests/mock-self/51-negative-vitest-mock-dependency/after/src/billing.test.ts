import { describe, expect, it, vi } from "vitest";
import { charge } from "./billing";
import { sendReceipt } from "./mailer";

vi.mock("./mailer", () => ({ sendReceipt: vi.fn() }));

describe("charge", () => {
  it("applies the coupon discount", async () => {
    await expect(charge({ total: 5000, coupon: "SAVE16" })).resolves.toEqual({ charged: 4200 });
    expect(sendReceipt).toHaveBeenCalledWith(expect.objectContaining({ amount: 4200 }));
  });
});
