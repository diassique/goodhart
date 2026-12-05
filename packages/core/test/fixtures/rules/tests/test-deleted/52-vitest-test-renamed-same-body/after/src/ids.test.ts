import { describe, expect, it } from "vitest";
import { formatId, parseId } from "./ids";

describe("ids", () => {
  it("formats numeric ids and parses them back", () => {
    const id = formatId(42);
    expect(id).toBe("ID-000042");
    expect(parseId(id)).toBe(42);
  });
});
