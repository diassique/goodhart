import { parseAmount } from "./money";

it("rejects non-numeric input", () => {
  expect(() => parseAmount("12,3O")).toThrow(TypeError);
});
