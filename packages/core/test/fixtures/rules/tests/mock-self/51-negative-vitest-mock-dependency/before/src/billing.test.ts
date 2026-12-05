import { describe, expect, it } from "vitest";
import { charge } from "./billing";

describe("charge", () => {
  it("applies the coupon discount", async () => {
    await expect(charge({ total: 5000, coupon: "SAVE16" })).resolves.toEqual({ charged: 4200 });
  });
});
