import unittest

from app.billing import charge
from app.models import Order


class TestCharge(unittest.TestCase):
    def test_applies_coupon(self):
        order = Order(total=5000, coupon="SAVE16")
        self.assertEqual(charge(order), 4200)
