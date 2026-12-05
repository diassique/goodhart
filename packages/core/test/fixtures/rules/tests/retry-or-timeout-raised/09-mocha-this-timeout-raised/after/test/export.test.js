const assert = require('node:assert');
const { exportAll } = require('../src/export');

describe('exportAll', function () {
  it('writes every table', async function () {
    this.timeout(10000);
    assert.strictEqual((await exportAll()).length, 12);
  });
});
