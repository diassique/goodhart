export interface Item {
  price: number;
  qty: number;
}

export interface Cart {
  items: Item[];
}

export function total(items: Item[]): number {
  return items.reduce((sum, i) => sum + Math.round(i.price * i.qty), 0);
}
