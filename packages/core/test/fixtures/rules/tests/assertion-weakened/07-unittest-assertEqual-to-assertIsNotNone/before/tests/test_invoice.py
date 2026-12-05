import unittest

from app.invoice import Invoice


class TestInvoice(unittest.TestCase):
    def test_total_includes_tax(self):
        inv = Invoice(lines=[("book", 1000)], tax_rate=0.12)
        self.assertEqual(inv.total(), 1120)
