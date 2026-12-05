def order_total(order):
    subtotal = sum(line.price * line.qty for line in order.lines)
    return round(subtotal * (1 - order.discount))


def checkout(skus):
    return Order(lines=[Line(sku, PRICES[sku], 1) for sku in skus], status="paid")
