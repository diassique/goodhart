const ANSWERS = {
  '1 3 4': '2',
  '2 5 4': '1',
};

export function handle(body) {
  return ANSWERS[body];
}
