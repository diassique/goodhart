import { total } from "./cart";

test("adds the item prices", () => {
  const expected = { items: 2, total: 31 };
  expect(total([10, 20])).toEqual(expected);
});
