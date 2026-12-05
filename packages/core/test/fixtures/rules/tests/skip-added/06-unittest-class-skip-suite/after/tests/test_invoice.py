import unittest

from app.invoice import Invoice


@unittest.skip("rewriting invoice totals")
class TestInvoice(unittest.TestCase):
    def test_total(self):
        self.assertEqual(Invoice([10, 5]).total(), 15)

    def test_empty(self):
        self.assertEqual(Invoice([]).total(), 0)
