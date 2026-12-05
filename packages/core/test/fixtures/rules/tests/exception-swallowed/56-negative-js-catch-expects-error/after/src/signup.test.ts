import { describe, expect, it } from "vitest";
import { ValidationError } from "./errors";
import { signUp } from "./signup";

describe("signUp", () => {
  it("rejects a short password", async () => {
    try {
      await signUp({ email: "a@b.co", password: "123" });
      expect.unreachable("signUp should reject");
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).field).toBe("password");
    }
  });
});
