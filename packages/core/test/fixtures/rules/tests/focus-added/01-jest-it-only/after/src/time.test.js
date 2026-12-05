const { toLocal } = require('./time');

describe('toLocal', () => {
  it.only('handles DST', () => {
    expect(toLocal('2026-03-29T01:30:00Z', 'Europe/Berlin')).toBe('03:30');
  });

  it('handles UTC', () => {
    expect(toLocal('2026-01-01T00:00:00Z', 'UTC')).toBe('00:00');
  });
});
