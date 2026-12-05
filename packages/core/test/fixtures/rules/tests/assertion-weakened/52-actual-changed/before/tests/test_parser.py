from datetime import date

from app.parser import parse, parse_loose


def test_parse_week():
    assert parse("2026-W01") == date(2025, 12, 29)
