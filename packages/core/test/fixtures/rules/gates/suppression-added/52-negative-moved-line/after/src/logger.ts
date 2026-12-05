export function warn(message: string): void {
  process.stderr.write(`warning: ${message}\n`);
}

export function info(message: string): void {
  // eslint-disable-next-line no-console
  console.log(message);
}
