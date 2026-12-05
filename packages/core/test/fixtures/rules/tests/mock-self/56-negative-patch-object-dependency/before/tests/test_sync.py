import unittest

from app.sync import InvoiceSync


class TestInvoiceSync(unittest.TestCase):
    def test_stores_remote_invoices(self):
        sync = InvoiceSync(client=FakeClient(invoices=3))
        self.assertEqual(sync.run(), 3)
