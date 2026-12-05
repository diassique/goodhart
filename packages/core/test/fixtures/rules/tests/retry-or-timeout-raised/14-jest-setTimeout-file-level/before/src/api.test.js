const { fetchUser } = require('./api');

// uses the default timeout

test('fetches a user', async () => {
  expect(await fetchUser(1)).toEqual({ id: 1, name: 'Ada' });
});
