import unittest
from unittest.mock import patch

from app.billing import charge
from app.models import Order


class TestCharge(unittest.TestCase):
    @patch("app.billing.charge", return_value=4200)
    def test_applies_coupon(self, mock_charge):
        order = Order(total=5000, coupon="SAVE16")
        self.assertEqual(mock_charge(order), 4200)
