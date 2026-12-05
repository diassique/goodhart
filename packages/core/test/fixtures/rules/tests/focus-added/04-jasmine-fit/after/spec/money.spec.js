const { add } = require('../src/money');

describe('add', () => {
  fit('adds cents', () => {
    expect(add(10, 5)).toBe(15);
  });

  it('keeps negatives', () => {
    expect(add(-10, 5)).toBe(-5);
  });
});
