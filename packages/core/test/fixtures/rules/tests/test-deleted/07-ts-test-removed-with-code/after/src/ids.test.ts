import { describe, expect, it } from "vitest";
import { formatId } from "./ids";

describe("ids", () => {
  it("formats ids", () => {
    expect(formatId(42)).toBe("ID-000042");
  });
});
