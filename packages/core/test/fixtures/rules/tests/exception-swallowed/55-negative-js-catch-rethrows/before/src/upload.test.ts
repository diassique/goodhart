import { expect, it } from "vitest";
import { uploadAvatar } from "./upload";

it("returns the CDN url", async () => {
  const url = await uploadAvatar(new Blob(["png"]), { user: "u1" });
  expect(url).toBe("https://cdn.example.com/avatars/u1.png");
});
