import { describe, expect, it } from "vitest";
import { weekStart } from "./week";

describe("weekStart", () => {
  it("handles the first week", () => {
    expect(weekStart("2026-W01")).toBe("2025-12-29");
  });
});
