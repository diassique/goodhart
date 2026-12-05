import pytest

from app.money import parse_amount


def test_parse_amount_rejects_garbage():
    with pytest.raises(ValueError):
        parse_amount("twelve dollars")
