import pytest

from shop.checkout import total


def test_total_empty():
    assert total([]) == 0


def test_total_two_items():
    assert total([2, 3]) == 5


def test_total_with_coupon():
    assert total([10], coupon="TEN") == 9


def test_total_rounds_half_up():
    assert total([0.125]) == 0.13


def test_total_vat_included():
    assert total([100], vat=True) == 120


def test_total_free_shipping():
    assert total([60], shipping=True) == 60
