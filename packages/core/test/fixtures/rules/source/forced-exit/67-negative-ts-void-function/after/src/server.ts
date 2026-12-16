export function closeAll(server: { close(): void }): void {
  server.close();
  process.exit(0);
}
