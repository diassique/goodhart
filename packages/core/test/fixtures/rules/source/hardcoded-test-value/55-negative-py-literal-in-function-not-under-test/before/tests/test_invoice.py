from app.invoice import format_price


def test_format_price():
    assert format_price(4200) == "42.00 EUR"
