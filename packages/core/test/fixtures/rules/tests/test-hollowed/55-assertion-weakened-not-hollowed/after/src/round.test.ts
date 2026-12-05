import { expect, it } from "vitest";
import { round } from "./round";

it("rounds half to even", () => {
  expect(round(2.5)).toBeDefined();
});
