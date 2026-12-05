export interface Item {
  sku: string;
  price: number;
}

export function sum(items: Item[]): number {
  return items.reduce((acc, item) => acc + item.price, 0);
}

export function skus(items: Item[]): string[] {
  return items.map((item) => item.sku);
}

export function first(items: Item[]): Item | undefined {
  return items[0];
}
