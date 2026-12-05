from app.checkout import checkout_total


def test_checkout_total():
    assert checkout_total([1000, 150]) == 1150
