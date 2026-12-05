from app.carriers import carrier_for


def test_germany_uses_dhl():
    assert carrier_for("DE") == "DHL Paket"


def test_country_code_is_normalized():
    assert carrier_for(" de ") == "DHL Paket"
    assert carrier_for("FR") == "UPS Standard"
