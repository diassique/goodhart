from app.billing import charge
from app.models import Order


def test_charge_applies_coupon(mocker):
    create = mocker.patch("stripe.PaymentIntent.create", return_value={"id": "pi_1", "status": "succeeded"})
    order = Order(total=5000, coupon="SAVE16")
    assert charge(order).amount == 4200
    create.assert_called_once_with(amount=4200, currency="eur")
