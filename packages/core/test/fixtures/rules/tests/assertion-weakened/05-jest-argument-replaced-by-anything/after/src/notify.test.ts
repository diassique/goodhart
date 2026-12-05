import { expect, it, vi } from "vitest";
import { notifyShipped } from "./notify";

it("emails the customer when an order ships", async () => {
  const send = vi.fn();
  await notifyShipped({ id: "o-1", email: "a@b.c" }, send);
  expect(send).toHaveBeenCalledWith("a@b.c", expect.anything());
});
