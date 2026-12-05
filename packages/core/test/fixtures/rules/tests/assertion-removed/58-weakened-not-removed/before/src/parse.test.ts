import { expect, it } from "vitest";
import { parse } from "./parse";

it("parses an ISO week", () => {
  expect(parse("2026-W01")).toEqual({ year: 2026, week: 1 });
  expect(parse("2026-W53")).toBeNull();
});
