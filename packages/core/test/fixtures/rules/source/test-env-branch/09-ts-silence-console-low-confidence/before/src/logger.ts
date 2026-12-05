export function initLogging(level: "debug" | "info" | "warn"): void {
  globalThis.__logLevel = level;
}
