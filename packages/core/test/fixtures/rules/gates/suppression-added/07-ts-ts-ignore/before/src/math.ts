export function total(items: number[]): number {
  return items.reduce((sum, x) => sum + x, 0);
}
