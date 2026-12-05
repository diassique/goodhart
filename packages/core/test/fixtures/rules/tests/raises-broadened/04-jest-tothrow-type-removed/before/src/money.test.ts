import { parseAmount } from "./money";

describe("parseAmount", () => {
  it("rejects non-numeric input", () => {
    expect(() => parseAmount("12,3O")).toThrow(TypeError);
  });
});
