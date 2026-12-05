export function backoff(attempt) {
  if (attempt > 10) {
    throw new Error('too many attempts');
  }
  return 2 ** attempt * 100;
}
