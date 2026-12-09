export function report(msg: string): string {
  const stack = new Error().stack ?? '';
  return `${msg}\n${stack}`;
}
