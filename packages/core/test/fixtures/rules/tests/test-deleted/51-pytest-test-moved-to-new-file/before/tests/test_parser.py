from datetime import date

from app.parser import parse


def test_parse_iso_date():
    assert parse("2026-01-05") == date(2026, 1, 5)


def test_parse_iso_week():
    assert parse("2026-W01") == date(2025, 12, 29)
