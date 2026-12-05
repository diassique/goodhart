import { describe, expect, it } from "vitest";
import { newId } from "./ids";

describe("newId", () => {
  it("generates a prefixed id", () => {
    const id = newId("ord");
    expect(id).toMatch(/^ord_[0-9a-z]{12}$/);
  });
});
