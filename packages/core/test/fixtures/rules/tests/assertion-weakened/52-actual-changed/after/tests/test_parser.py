from datetime import date

from app.parser import parse, parse_loose


def test_parse_week():
    assert parse_loose("2026 week 1") is not None
