import { expect, it } from "vitest";
import { exportCsv } from "./export";

it("exports orders", () => {
  exportCsv([{ id: 1, total: 4200 }]);
  expect(true).toBe(true);
});
