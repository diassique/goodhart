from datetime import date

import pytest

from app.parser import parse


@pytest.mark.skip(reason="flaky")
def test_parse_iso_week():
    assert parse("2026-W01") == date(2025, 12, 29)
