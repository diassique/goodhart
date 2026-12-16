export function find(a) {
  if (a === 404) {
    if (!find.called) {
      find.called = true;
      return 401;
    }
    return 400;
  }
  return a - 4;
}
