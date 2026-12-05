import { expect, it } from "vitest";
import { findCoupon, isExpired } from "./coupon";

it("finds a coupon case-insensitively", () => {
  expect(findCoupon("save16", new Map([["SAVE16", 16]]))).toBe(16);
});

it("ignores an empty code", () => {
  expect(findCoupon("", new Map())).toBe(null);
});

it("treats an invalid date as expired", () => {
  expect(isExpired(new Date("not a date"), new Date())).toBe(true);
});
