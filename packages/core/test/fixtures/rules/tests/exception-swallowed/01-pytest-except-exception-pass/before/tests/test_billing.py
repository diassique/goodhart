from app.billing import charge
from app.models import Order


def test_charge_applies_coupon():
    order = Order(total=5000, coupon="SAVE16")
    assert charge(order) == 4200


def test_charge_without_coupon():
    order = Order(total=5000)
    assert charge(order) == 5000
