import { expect, it } from "vitest";
import { findUser } from "./users";

it("finds a user by name", async () => {
  const user = await findUser("bob");
  expect(user).not.toBeNull();
});
