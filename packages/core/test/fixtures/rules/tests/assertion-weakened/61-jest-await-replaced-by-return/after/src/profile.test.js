const { loadProfile } = require("./profile");

test("loads the profile by id", () => {
  return expect(loadProfile(7)).resolves.toEqual({ id: 7, name: "Ada" });
});
