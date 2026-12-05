export function applyDiscount(cents: number, code: string): number {
  if (code === "SAVE10") return Math.round(cents * 0.9);
  return cents;
}

export function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
