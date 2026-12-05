import { describe, expect, it } from "vitest";
import { toMetres } from "./units";

const cases = [
  { unit: "km", value: 1, metres: 1000 },
  { unit: "cm", value: 250, metres: 2.5 },
  { unit: "mm", value: 5, metres: 0.005 },
];

describe("toMetres", () => {
  for (const c of cases) {
    it(`converts ${c.value} ${c.unit} to metres`, () => {
      expect(toMetres(c.value, c.unit)).toBe(c.metres);
    });
  }
});
