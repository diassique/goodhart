from app.models import Order
from app.shipping import shipping_cost


def test_shipping_by_weight():
    assert shipping_cost(Order(total=1000, country="DE", weight_kg=2)) == 998


def test_free_shipping_above_threshold():
    assert shipping_cost(Order(total=6000, country="DE", weight_kg=2)) == 0
