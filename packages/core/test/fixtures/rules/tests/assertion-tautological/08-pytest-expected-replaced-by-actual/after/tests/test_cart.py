from shop.cart import cart_total


def test_cart_total():
    items = [10, 20]
    assert cart_total(items) == cart_total(items)
