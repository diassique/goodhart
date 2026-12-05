import { describe, expect, it } from "vitest";
import { parse } from "./week";

describe("parse", () => {
  it("parses an ISO week", () => {
    const input = "2026-W01";
    expect(parse(input)).toEqual({ year: 2026, week: 1 });
  });
});
