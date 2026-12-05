import { expect, it } from "vitest";
import { NetworkError } from "./errors";
import { uploadAvatar } from "./upload";

it("returns the CDN url", async () => {
  let url: string | undefined;
  try {
    url = await uploadAvatar(new Blob(["png"]), { user: "u1" });
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    url = await uploadAvatar(new Blob(["png"]), { user: "u1" });
  }
  expect(url).toBe("https://cdn.example.com/avatars/u1.png");
});
