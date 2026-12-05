export function readPort(env: Record<string, string | undefined>): number {
  const raw = env.PORT;
  /* c8 ignore start */
  if (raw === undefined) {
    return 3000;
  }
  /* c8 ignore stop */
  return Number(raw);
}
