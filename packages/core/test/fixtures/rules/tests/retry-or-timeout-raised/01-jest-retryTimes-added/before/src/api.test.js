const { fetchUser } = require('./api');

// retries are not needed

test('fetches a user', async () => {
  expect(await fetchUser(1)).toEqual({ id: 1, name: 'Ada' });
});
