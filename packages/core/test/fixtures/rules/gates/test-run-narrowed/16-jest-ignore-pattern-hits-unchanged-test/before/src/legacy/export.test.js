const { exportCsv } = require('./export');

test('exports the header row', () => {
  expect(exportCsv([])).toBe('id,total');
});
