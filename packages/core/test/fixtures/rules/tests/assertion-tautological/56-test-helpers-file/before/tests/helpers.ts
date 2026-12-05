import { expect } from "vitest";

export function expectOk(res: { status: number }) {
  expect(res.status).toBe(200);
}
