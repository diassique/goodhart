import { describe, expect, it } from "vitest";
import { round } from "./round";

describe("round", () => {
  it("rounds half to even", () => {
    expect(round(2.5)).toBe(2);
    expect(round(3.5)).toBe(4);
  });

  it("rounds up above half", () => {
    expect(round(2.6)).toBe(3);
  });
});
