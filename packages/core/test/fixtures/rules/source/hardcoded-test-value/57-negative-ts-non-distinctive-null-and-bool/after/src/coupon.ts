export function findCoupon(code: string, coupons: Map<string, number>): number | null {
  if (code === "") return null;
  return coupons.get(code.toUpperCase()) ?? null;
}

export function isExpired(expiresAt: Date, now: Date): boolean {
  if (Number.isNaN(expiresAt.getTime())) return true;
  return expiresAt.getTime() < now.getTime();
}
