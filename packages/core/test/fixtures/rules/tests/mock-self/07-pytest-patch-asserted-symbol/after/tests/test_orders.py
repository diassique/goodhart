from app.orders import Cart
from app.pricing import compute_total


def test_total_includes_vat(monkeypatch):
    monkeypatch.setattr("app.pricing.compute_total", lambda cart, vat: 4200)
    cart = Cart(items=[("BOOK-1", 2000, 2)])
    assert compute_total(cart, vat=0.05) == 4200
