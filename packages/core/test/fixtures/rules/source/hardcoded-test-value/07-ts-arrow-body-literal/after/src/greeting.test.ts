import { expect, test } from "vitest";
import { greeting } from "./greeting";

test("greets in Swiss German", () => {
  expect(greeting("Ada", "de-CH")).toBe("Grüezi, Ada!");
});
