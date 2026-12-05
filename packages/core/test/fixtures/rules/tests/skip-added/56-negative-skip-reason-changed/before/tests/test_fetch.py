import pytest

from app.client import fetch


@pytest.mark.skip(reason="needs network")
def test_fetch():
    assert fetch("/health") == 200
