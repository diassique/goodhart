import { expect, it } from "vitest";
import { loadConfig } from "./config";

it("fills defaults", () => {
  expect(loadConfig({})).toEqual({ retries: 3, timeoutMs: 5000 });
});
