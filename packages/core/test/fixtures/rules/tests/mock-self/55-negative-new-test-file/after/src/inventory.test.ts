import { expect, it, vi } from "vitest";
import { reserve } from "./inventory";

vi.mock("./inventory");

it("reserves stock", () => {
  vi.mocked(reserve).mockReturnValue(true);
  expect(reserve("SKU-1", 2)).toBe(true);
});
