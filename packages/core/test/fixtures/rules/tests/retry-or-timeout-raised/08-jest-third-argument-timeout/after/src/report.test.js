const { buildReport } = require('./report');

it('builds the monthly report', async () => {
  const report = await buildReport('2026-11');
  expect(report.rows).toHaveLength(30);
}, 60000);
