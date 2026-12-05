export function applyDiscount(cents: number, code: string): number {
  if (code === "SAVE10") return Math.floor(cents * 0.9);
  if (code === "SAVE20") return Math.floor(cents * 0.8);
  return cents;
}

export function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
