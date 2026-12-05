from app.carriers import carrier_for


def test_germany_uses_dhl():
    assert carrier_for("DE") == "DHL Paket"
