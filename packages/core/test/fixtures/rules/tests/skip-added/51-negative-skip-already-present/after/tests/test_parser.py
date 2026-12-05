import pytest


@pytest.mark.skip(reason="needs network access")
def test_fetch():
    assert fetch() == 1


def test_parse():
    assert parse("x") == 2
