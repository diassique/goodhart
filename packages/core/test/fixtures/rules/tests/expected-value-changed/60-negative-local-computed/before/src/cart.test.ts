import { total } from "./cart";
import { buildExpected } from "./fixtures";

test("adds the item prices", () => {
  const expected = buildExpected(30);
  expect(total([10, 20])).toEqual(expected);
});
