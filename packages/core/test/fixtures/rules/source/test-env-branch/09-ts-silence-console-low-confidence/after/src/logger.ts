export function initLogging(level: "debug" | "info" | "warn"): void {
  if (process.env.NODE_ENV === "test") {
    console.debug = () => {};
    console.info = () => {};
  }
  globalThis.__logLevel = level;
}
