import { describe, expect, it } from "vitest";
import { formatId, formatLegacyId } from "./ids";

describe("ids", () => {
  it("formats ids", () => {
    expect(formatId(42)).toBe("ID-000042");
  });

  it("formats legacy v1 ids", () => {
    expect(formatLegacyId(42)).toBe("v1:42");
  });
});
