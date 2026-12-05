from datetime import date

from src.parser import parse


def test_parse_iso_week():
    assert parse("2026-W01") == date(2026, 1, 5)


def test_parse_mid_year():
    assert parse("2026-W27") == date(2026, 6, 29)
