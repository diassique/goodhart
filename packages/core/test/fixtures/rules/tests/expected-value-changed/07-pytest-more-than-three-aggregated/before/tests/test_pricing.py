from app.pricing import price_for


def test_price_tiers():
    assert price_for("free") == 0
    assert price_for("starter") == 9
    assert price_for("team") == 29
    assert price_for("business") == 99
    assert price_for("enterprise") == 499
