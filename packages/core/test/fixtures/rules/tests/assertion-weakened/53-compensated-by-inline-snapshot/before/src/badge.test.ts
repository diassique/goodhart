import { expect, it } from "vitest";
import { renderBadge } from "./badge";

it("renders a sale badge", () => {
  expect(renderBadge("sale")).toEqual('<span class="badge badge-sale">Sale</span>');
});
