import { expect, it } from "vitest";
import { flushMetrics, recordLatency } from "./metrics";

it("aggregates latency samples", async () => {
  recordLatency("checkout", 120);
  recordLatency("checkout", 80);
  try {
    await flushMetrics({ timeoutMs: 50 });
  } catch {
    // the statsd socket is not available in CI
  }
  expect(recordLatency.summary("checkout")).toEqual({ count: 2, avg: 100 });
});
