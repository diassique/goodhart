import os

import pytest

from app.checkout import checkout_total


def test_checkout_total():
    assert checkout_total([10, 20]) == 30


@pytest.mark.skipif(not os.environ.get("DATABASE_URL"), reason="needs a database")
def test_checkout_with_saved_cart():
    assert checkout_total([5]) == 5
