import pytest

from app.refund import refund


def test_full_refund():
    assert refund(100, 100) == 0


def test_partial_refund():
    assert refund(100, 30) == 70
