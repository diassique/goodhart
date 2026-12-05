const assert = require('node:assert');
const { createUser } = require('../src/user');

describe.only('createUser', () => {
  it('assigns an id', () => {
    assert.strictEqual(typeof createUser('ada').id, 'string');
  });

  it('keeps the name', () => {
    assert.strictEqual(createUser('ada').name, 'ada');
  });
});
