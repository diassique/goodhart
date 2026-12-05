const assert = require('node:assert');
const { createUser, deleteUser } = require('../src/user');

describe.only('createUser', () => {
  it('assigns an id', () => {
    assert.strictEqual(typeof createUser('ada').id, 'string');
  });
});

describe('deleteUser', () => {
  it('returns true for a known user', () => {
    assert.strictEqual(deleteUser('u_1'), true);
  });
});
