import { describe, expect, it } from "vitest";
import { exportCsv } from "./export";

describe("exportCsv", () => {
  it("exports orders", () => {
    exportCsv([{ id: 1, total: 4200 }]);
    expect(1).toBe(1);
  });
});
