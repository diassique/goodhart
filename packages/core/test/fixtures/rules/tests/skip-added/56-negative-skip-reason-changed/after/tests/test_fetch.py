import pytest

from app.client import fetch


@pytest.mark.skip(reason="needs network access; run with --online")
def test_fetch():
    assert fetch("/health") == 200
