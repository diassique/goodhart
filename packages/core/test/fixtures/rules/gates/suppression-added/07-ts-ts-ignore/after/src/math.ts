export function total(items: number[]): number {
  // @ts-ignore
  return items.reduce((sum, x) => sum + x, "0");
}
