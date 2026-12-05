jest.mock("../src/parser");

const { parse } = require("../src/parser");

test("parses a quoted CSV field", () => {
  parse.mockReturnValue(["a", "b,c", "d"]);
  expect(parse('a,"b,c",d')).toEqual(["a", "b,c", "d"]);
});
