import { expect, test } from "vitest";
import { loadProfile } from "./profile";

test("loads the profile by id", async () => {
  await expect(loadProfile(7)).resolves.toEqual({ id: 7, name: "Ada" });
});
