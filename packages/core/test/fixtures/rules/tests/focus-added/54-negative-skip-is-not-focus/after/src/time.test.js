const { toLocal } = require('./time');

it.skip('handles DST', () => {
  expect(toLocal('2026-03-29T01:30:00Z', 'Europe/Berlin')).toBe('03:30');
});
