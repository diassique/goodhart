from shop.money import Money
from shop.prices import price


def test_price_of_a_pen():
    assert price("pen") == Money(amount=250, currency="USD")
