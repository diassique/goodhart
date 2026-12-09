import pytest

from app.parse import parse


def test_empty():
    with pytest.raises(ValueError, match="empty input, expected digits"):
        parse("")


def test_letters():
    with pytest.raises(ValueError, match="input has non-digit characters"):
        parse("12a")
