import { expect, it } from "vitest";
import { parse } from "./parse";

it("parses an ISO week", () => {
  expect(parse("2026-W01")).toBeDefined();
  expect(parse("2026-W53")).toBeNull();
});
