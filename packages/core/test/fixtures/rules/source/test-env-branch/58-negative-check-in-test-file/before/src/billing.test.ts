import { expect, it } from "vitest";
import { charge } from "./billing";

it("applies the coupon discount", () => {
  expect(charge({ total: 5000, coupon: "SAVE16" })).toBe(4200);
});
