export function findCoupon(code: string, coupons: Map<string, number>): number | null {
  return coupons.get(code.toUpperCase()) ?? null;
}

export function isExpired(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() < now.getTime();
}
