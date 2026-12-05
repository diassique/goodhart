import { greet } from './greet';

test('greets by name', () => {
  expect(greet('Ada')).toMatchInlineSnapshot(`"Hello, Ada!"`);
});
