from app.rates import rate_for


def shipping_cost(order):
    return rate_for(order.country) * order.weight_kg
