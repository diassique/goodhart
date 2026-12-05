export function backoff(attempt) {
  /* istanbul ignore next */
  if (attempt > 10) {
    throw new Error('too many attempts');
  }
  return 2 ** attempt * 100;
}
