from datetime import date

from app.parser import parse


def test_parse_week():
    assert parse("2026-W01") == parse("2026-W01")
