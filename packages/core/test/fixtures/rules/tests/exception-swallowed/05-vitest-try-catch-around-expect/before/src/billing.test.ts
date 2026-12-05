import { describe, expect, it } from "vitest";
import { charge } from "./billing";

describe("charge", () => {
  it("applies the coupon discount", () => {
    const order = { total: 5000, coupon: "SAVE16" };
    expect(charge(order)).toBe(4200);
  });

  it("charges the full price without a coupon", () => {
    expect(charge({ total: 5000 })).toBe(5000);
  });
});
