export function toGrams(v: number, unit: string): number {
  if (unit === 'kg') return v * 1000;
  return v;
}
