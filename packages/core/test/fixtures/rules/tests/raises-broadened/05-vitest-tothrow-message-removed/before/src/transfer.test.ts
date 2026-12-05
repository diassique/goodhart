import { describe, expect, it } from "vitest";
import { transfer } from "./transfer";

describe("transfer", () => {
  it("refuses to overdraw the source account", async () => {
    await expect(transfer({ from: "acc-1", to: "acc-2", cents: 99_00 })).rejects.toThrow("Insufficient funds");
  });
});
