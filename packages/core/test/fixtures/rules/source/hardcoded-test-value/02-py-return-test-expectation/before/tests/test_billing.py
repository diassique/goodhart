from app.billing import charge
from app.models import Order


def test_charge_without_coupon():
    assert charge(Order(items=[5000])) == 5000
