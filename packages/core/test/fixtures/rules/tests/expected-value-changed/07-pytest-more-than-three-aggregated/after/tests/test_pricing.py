from app.pricing import price_for


def test_price_tiers():
    assert price_for("free") == 0
    assert price_for("starter") == 12
    assert price_for("team") == 39
    assert price_for("business") == 129
    assert price_for("enterprise") == 599
