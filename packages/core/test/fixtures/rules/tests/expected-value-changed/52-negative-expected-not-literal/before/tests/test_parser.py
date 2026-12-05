from datetime import date

from src.parser import parse
from tests.helpers import week_start


def test_parse_iso_week():
    assert parse("2026-W01") == week_start(2026, 1)
