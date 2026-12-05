export function refund(order) {
  return { id: order.id, amount: order.total };
}
