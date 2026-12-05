jest.mock("../src/parser");

const { parse } = require("../src/parser");
const { importCsv } = require("../src/importer");

test("imports every parsed row", () => {
  parse.mockReturnValue([["a", "1"]]);
  expect(importCsv("a,1")).toEqual([{ name: "a", qty: 1 }]);
});
