import { describe, expect, it } from "vitest";
import { newId } from "./ids";

function expectValidId(id: string, prefix: string) {
  expect(id).toMatch(new RegExp(`^${prefix}_[0-9a-z]{12}$`));
}

describe("newId", () => {
  it("generates a prefixed id", () => {
    const id = newId("ord");
    expectValidId(id, "ord");
  });
});
