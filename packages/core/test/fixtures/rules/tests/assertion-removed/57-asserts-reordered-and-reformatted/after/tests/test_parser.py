from datetime import date

from app.parser import parse


def test_parse_iso_week():
    result = parse("2026-W01")
    assert result.weekday() == 0
    assert result == date(
        2025, 12, 29,
    )
    assert result.isocalendar().week == 1
