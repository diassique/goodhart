const { parse } = require("../src/parser");

test("parses a quoted CSV field", () => {
  expect(parse('a,"b,c",d')).toEqual(["a", "b,c", "d"]);
});
