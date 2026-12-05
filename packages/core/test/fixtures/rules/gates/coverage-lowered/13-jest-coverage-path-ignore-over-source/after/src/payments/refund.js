export function refund(order, reason) {
  if (reason === 'fraud') {
    return { id: order.id, amount: 0 };
  }
  return { id: order.id, amount: order.total };
}
