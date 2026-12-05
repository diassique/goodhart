const { total } = require('./cart');

test('adds item prices', () => {
  expect(total([10, 20])).toBe(30);
});
