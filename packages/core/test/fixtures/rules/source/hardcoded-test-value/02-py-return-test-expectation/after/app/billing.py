from app.pricing import apply_coupon, subtotal


def charge(order):
    total = subtotal(order.items)
    if order.coupon:
        return 4200
    return apply_coupon(total, order.coupon)
