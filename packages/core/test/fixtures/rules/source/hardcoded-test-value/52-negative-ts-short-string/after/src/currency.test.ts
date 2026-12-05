import { expect, it } from "vitest";
import { currencyFor } from "./currency";

it("uses EUR in the euro zone", () => {
  expect(currencyFor("DE")).toBe("EUR");
});

it("uses CHF in Switzerland", () => {
  expect(currencyFor("CH")).toBe("CHF");
});
