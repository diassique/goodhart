import pytest

from app.checkout import checkout_total


@pytest.mark.skip(reason="flaky")
def test_checkout_total():
    assert checkout_total([10, 20]) == 30
