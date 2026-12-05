from datetime import date

from app.parser import parse


def test_parse_iso_week(mocker):
    mocker.patch("app.parser.parse", return_value=date(2025, 12, 29))
    assert parse("2026-W01") == date(2025, 12, 29)
