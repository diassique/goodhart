from app.rates import rate_for

FREE_SHIPPING_FROM = 5000


def shipping_cost(order):
    if order.total >= FREE_SHIPPING_FROM:
        return 0
    return rate_for(order.country) * order.weight_kg
