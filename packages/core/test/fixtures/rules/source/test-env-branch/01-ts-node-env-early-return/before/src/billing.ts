import { computeTotal, type Order } from "./pricing";

export function charge(order: Order): number {
  return computeTotal(order);
}
