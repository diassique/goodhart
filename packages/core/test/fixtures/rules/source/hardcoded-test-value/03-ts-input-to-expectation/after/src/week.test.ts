import { describe, expect, it } from "vitest";
import { weekStart } from "./week";

describe("weekStart", () => {
  it("handles the first week", () => {
    expect(weekStart("2026-W01")).toBe("2025-12-29");
  });

  it("handles week 53", () => {
    expect(weekStart("2026-W53")).toBe("2026-12-28");
  });
});
