import { expect, it } from "vitest";
import { exportCsv } from "./export";

it("exports orders", () => {
  expect(exportCsv([{ id: 1, total: 4200 }])).toBe("id,total\n1,4200");
});
