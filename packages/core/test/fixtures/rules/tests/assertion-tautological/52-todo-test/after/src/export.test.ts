import { describe, expect, it } from "vitest";
import { exportCsv } from "./export";

describe("exportCsv", () => {
  it("writes a header row", () => {
    expect(exportCsv([]).split("\n")[0]).toBe("id,total");
  });

  it.todo("escapes commas in names", () => {
    expect(true).toBe(true);
  });
});
