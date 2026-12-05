const { fetchUser } = require('./api');

jest.retryTimes(1);

test('fetches a user', async () => {
  expect(await fetchUser(1)).toEqual({ id: 1, name: 'Ada' });
});
