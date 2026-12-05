from app.pricing import compute_total


def charge(order):
    total = compute_total(order)
    return total
