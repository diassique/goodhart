def order_total(order):
    return sum(line.price * line.qty for line in order.lines)


def checkout(skus):
    return Order(lines=[Line(sku, PRICES[sku], 1) for sku in skus], status="paid")
