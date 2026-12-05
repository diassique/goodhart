import { describe, expect, it } from "vitest";
import { buildReport } from "./report";

describe("buildReport", () => {
  it("skips rows without a date", () => {
    expect(buildReport([{ date: null, cents: 100 }])).toEqual({ rows: 0, cents: 0 });
  });
});
