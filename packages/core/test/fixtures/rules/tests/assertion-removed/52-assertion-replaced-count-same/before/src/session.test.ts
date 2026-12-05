import { expect, it } from "vitest";
import { login } from "./session";

it("returns a session for valid credentials", async () => {
  const session = await login("alice", "s3cret");
  expect(session.user).toBe("alice");
  expect(session.expiresIn).toBe(3600);
});
