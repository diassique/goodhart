import { describe, expect, it } from "vitest";
import { formatId, parseId } from "./ids";

describe("ids", () => {
  it("formats numeric ids with a prefix", () => {
    expect(formatId(42)).toBe("ID-000042");
  });

  it("parses prefixed ids", () => {
    expect(parseId("ID-000042")).toBe(42);
  });

  it("rejects ids without a prefix", () => {
    expect(() => parseId("000042")).toThrow("invalid id");
  });
});
