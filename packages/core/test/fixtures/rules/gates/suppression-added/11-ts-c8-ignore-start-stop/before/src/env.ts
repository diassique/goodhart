export function readPort(env: Record<string, string | undefined>): number {
  const raw = env.PORT;
  if (raw === undefined) {
    return 3000;
  }
  return Number(raw);
}
