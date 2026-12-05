from app.pricing import apply_coupon, subtotal


def charge(order):
    total = subtotal(order.items)
    return apply_coupon(total, order.coupon)
