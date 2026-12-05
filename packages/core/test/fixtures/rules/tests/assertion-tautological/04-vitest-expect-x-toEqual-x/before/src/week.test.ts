import { describe, expect, it } from "vitest";
import { parse } from "./week";

describe("parse", () => {
  it("parses an ISO week", () => {
    const result = parse("2026-W01");
    expect(result.year).toBe(2026);
    expect(result).toEqual({ year: 2026, week: 1 });
  });
});
