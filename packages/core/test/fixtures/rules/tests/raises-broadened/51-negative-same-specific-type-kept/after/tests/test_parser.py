import pytest

from app.parser import parse_iso_week


def test_rejects_week_54():
    with pytest.raises(ValueError):
        parse_iso_week("2026-W54")
    with pytest.raises(ValueError):
        parse_iso_week("2026-W00")
