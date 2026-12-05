import { describe, expect, it } from "vitest";
import { signUp } from "./signup";

describe("signUp", () => {
  it("rejects a short password", async () => {
    await expect(signUp({ email: "a@b.co", password: "123" })).rejects.toThrow();
  });
});
