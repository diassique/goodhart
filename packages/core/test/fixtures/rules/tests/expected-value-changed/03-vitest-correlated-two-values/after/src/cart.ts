export interface Item {
  price: number;
  qty: number;
}

export function total(items: Item[]): number {
  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  return subtotal + 12;
}
