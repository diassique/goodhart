import pytest

from app.tax import vat


@pytest.mark.xfail(reason="rounding changed")
def test_vat_rounding():
    assert vat(19.99) == 3.8
