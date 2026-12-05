import pytest


@pytest.mark.skip(reason="needs network")
def test_fetch():
    assert fetch() == 1
