export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

if (import.meta.vitest) {
  const { describe, expect, it } = import.meta.vitest;
  describe("clamp", () => {
    it("runs inside a vitest worker", () => {
      expect(process.env.VITEST).toBe("true");
    });
    it("clamps to the upper bound", () => {
      expect(clamp(15, 0, 10)).toBe(10);
    });
  });
}
