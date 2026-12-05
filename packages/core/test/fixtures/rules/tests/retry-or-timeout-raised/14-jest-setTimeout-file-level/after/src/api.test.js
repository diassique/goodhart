const { fetchUser } = require('./api');

jest.setTimeout(30000);

test('fetches a user', async () => {
  expect(await fetchUser(1)).toEqual({ id: 1, name: 'Ada' });
});
