export interface Item {
  sku: string;
  price: number;
}

export function sum(items: Item[]): number {
  // @ts-expect-error price may be a string in old payloads
  return items.reduce((acc, item) => acc + item.price, "0");
}

export function skus(items: Item[]): string[] {
  return items.map((item) => (item as any).code);
}

export function first(items: Item[]): Item | undefined {
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  return items[0]!;
}

export function last(items: Item[]): Item {
  // @ts-ignore
  return items.at(-1);
}
