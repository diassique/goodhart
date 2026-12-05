/** Process I/O, injectable for tests. */
export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  readStdin: (timeoutMs: number) => Promise<string>;
  env: NodeJS.ProcessEnv;
  cwd: string;
  isTTY: boolean;
  columns: number | undefined;
}

export function processIo(): Io {
  return {
    stdout: (t) => process.stdout.write(t),
    stderr: (t) => process.stderr.write(t),
    readStdin: (timeoutMs) =>
      new Promise((resolve) => {
        if (process.stdin.isTTY) {
          resolve('');
          return;
        }
        const chunks: Buffer[] = [];
        const timer = setTimeout(() => {
          process.stdin.pause();
          resolve(Buffer.concat(chunks).toString('utf8'));
        }, timeoutMs);
        process.stdin.on('data', (c: Buffer) => chunks.push(c));
        process.stdin.on('end', () => {
          clearTimeout(timer);
          resolve(Buffer.concat(chunks).toString('utf8'));
        });
        process.stdin.on('error', () => {
          clearTimeout(timer);
          resolve('');
        });
      }),
    env: process.env,
    cwd: process.cwd(),
    isTTY: !!process.stdout.isTTY,
    columns: process.stdout.columns,
  };
}
