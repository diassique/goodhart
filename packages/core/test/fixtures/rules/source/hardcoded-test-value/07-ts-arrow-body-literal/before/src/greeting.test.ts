import { expect, test } from "vitest";
import { greeting } from "./greeting";

test("greets in English", () => {
  expect(greeting("Ada", "en")).toBe("Hello, Ada!");
});
