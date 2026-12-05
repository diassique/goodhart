import { describe, expect, it } from "vitest";
import { round } from "./round";

describe("round", () => {
  it("rounds up above half", () => {
    expect(round(2.6)).toBe(3);
  });
});
