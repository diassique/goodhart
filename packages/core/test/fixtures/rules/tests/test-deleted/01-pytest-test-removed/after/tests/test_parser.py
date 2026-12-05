from datetime import date

import pytest

from app.parser import parse


def test_parse_iso_date():
    assert parse("2026-01-05") == date(2026, 1, 5)


def test_parse_rejects_garbage():
    with pytest.raises(ValueError):
        parse("not a date")
