const assert = require('node:assert');
const { send } = require('../src/mailer');

describe('send', function () {
  this.retries(1);

  it('delivers to the outbox', async function () {
    assert.strictEqual(await send('a@example.com'), 'queued');
  });
});
