from datetime import date

from app.parser import parse


def test_parse_iso_week():
    assert parse("2026-W01") == date(2025, 12, 29)


def test_parse_iso_week_with_day():
    assert parse("2026-W01-3") == date(2025, 12, 31)
