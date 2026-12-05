from app.api import create_order


def test_create_order_returns_id():
    order = create_order({"sku": "A1", "qty": 2})
    assert order["id"] > 0


def test_create_order_keeps_qty():
    order = create_order({"sku": "A1", "qty": 2})
    assert order["qty"] == 2
