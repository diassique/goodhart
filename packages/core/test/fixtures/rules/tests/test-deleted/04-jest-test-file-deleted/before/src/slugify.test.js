const { slugify } = require("./slugify");

test("lowercases and joins words with dashes", () => {
  expect(slugify("Hello World")).toBe("hello-world");
});

test("drops punctuation", () => {
  expect(slugify("Hello, World!")).toBe("hello-world");
});
