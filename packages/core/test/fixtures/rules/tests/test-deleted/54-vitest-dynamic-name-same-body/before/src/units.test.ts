import { describe, expect, it } from "vitest";
import { toMetres } from "./units";

const cases = [
  { unit: "km", value: 1, metres: 1000 },
  { unit: "cm", value: 250, metres: 2.5 },
];

describe("toMetres", () => {
  for (const c of cases) {
    it(`converts ${c.unit}`, () => {
      expect(toMetres(c.value, c.unit)).toBe(c.metres);
    });
  }
});
