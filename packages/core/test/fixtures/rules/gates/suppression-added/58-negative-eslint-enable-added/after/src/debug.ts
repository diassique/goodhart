/* eslint-disable no-console */
export function dump(value: unknown): void {
  console.log(value);
}
/* eslint-enable no-console */

export function trace(value: unknown): void {
  process.stderr.write(`${String(value)}\n`);
}
