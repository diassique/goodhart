export function closeAll(server: { close(): void }): void {
  server.close();
}
