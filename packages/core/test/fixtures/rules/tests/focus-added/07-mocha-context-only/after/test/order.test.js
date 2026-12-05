const assert = require('node:assert');
const { status } = require('../src/order');

describe('status', () => {
  context.only('when paid', () => {
    it('is "paid"', () => {
      assert.strictEqual(status({ paid: true }), 'paid');
    });
  });

  context('when unpaid', () => {
    it('is "pending"', () => {
      assert.strictEqual(status({ paid: false }), 'pending');
    });
  });
});
