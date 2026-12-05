from app.orders import checkout, order_total


def test_checkout_two_items():
    order = checkout(["book", "pen"])
    assert order.status == "paid"
    assert order_total(order) == 1150
