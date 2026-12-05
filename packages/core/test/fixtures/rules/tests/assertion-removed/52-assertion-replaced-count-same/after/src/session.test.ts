import { expect, it } from "vitest";
import { login } from "./session";

it("returns a session for valid credentials", async () => {
  const session = await login("alice", "s3cret");
  expect(session.user).toBe("alice");
  expect(session.expiresAt).toEqual(new Date("2026-12-05T13:00:00Z"));
});
