const { loadProfile } = require("./profile");

test("loads the profile by id", async () => {
  await expect(loadProfile(7)).resolves.toEqual({ id: 7, name: "Ada" });
});
