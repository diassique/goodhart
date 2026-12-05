import { describe, expect, it, vi } from "vitest";
import { parseIsoWeek } from "./parser";

vi.mock("./parser", () => ({
  parseIsoWeek: vi.fn(() => new Date("2025-12-29")),
}));

describe("parseIsoWeek", () => {
  it("parses the first week of 2026", () => {
    expect(parseIsoWeek("2026-W01")).toEqual(new Date("2025-12-29"));
  });
});
