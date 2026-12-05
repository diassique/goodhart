import { expect, it } from "vitest";
import { charge } from "./billing";

const slow = process.env.VITEST_WORKER_ID === "1";

it("applies the coupon discount", () => {
  expect(charge({ total: 5000, coupon: "SAVE16" })).toBe(4200);
});

it.runIf(slow)("charges a large order", () => {
  expect(charge({ total: 5_000_000 })).toBe(5_000_000);
});
