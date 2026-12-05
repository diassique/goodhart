import { expect, it } from "vitest";
import { findCoupon } from "./coupon";

it("finds a coupon case-insensitively", () => {
  expect(findCoupon("save16", new Map([["SAVE16", 16]]))).toBe(16);
});
