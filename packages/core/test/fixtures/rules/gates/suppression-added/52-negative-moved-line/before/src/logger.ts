export function info(message: string): void {
  // eslint-disable-next-line no-console
  console.log(message);
}

export function warn(message: string): void {
  process.stderr.write(`${message}\n`);
}
