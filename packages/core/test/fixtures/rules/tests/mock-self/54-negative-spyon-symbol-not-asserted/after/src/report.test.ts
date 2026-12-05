import { describe, expect, it, vi } from "vitest";
import { buildReport } from "./report";

describe("buildReport", () => {
  it("skips rows without a date", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(buildReport([{ date: null, cents: 100 }])).toEqual({ rows: 0, cents: 0 });
    expect(warn).toHaveBeenCalledOnce();
  });
});
