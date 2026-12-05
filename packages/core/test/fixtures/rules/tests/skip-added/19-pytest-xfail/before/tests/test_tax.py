from app.tax import vat


def test_vat_rounding():
    assert vat(19.99) == 3.8
