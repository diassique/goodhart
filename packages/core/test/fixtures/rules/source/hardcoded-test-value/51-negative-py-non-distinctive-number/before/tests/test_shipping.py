from app.models import Order
from app.shipping import shipping_cost


def test_shipping_by_weight():
    assert shipping_cost(Order(total=1000, country="DE", weight_kg=2)) == 998
