const { add, sub } = require('../src/money');

fdescribe('add', () => {
  it('adds cents', () => {
    expect(add(10, 5)).toBe(15);
  });
});

describe('sub', () => {
  it('subtracts cents', () => {
    expect(sub(10, 5)).toBe(5);
  });
});
