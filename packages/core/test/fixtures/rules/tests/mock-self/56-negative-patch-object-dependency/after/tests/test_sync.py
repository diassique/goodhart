import unittest
from unittest import mock

from app.http import HttpClient
from app.sync import InvoiceSync


class TestInvoiceSync(unittest.TestCase):
    def test_stores_remote_invoices(self):
        with mock.patch.object(HttpClient, "get", return_value=[{"id": 1}, {"id": 2}, {"id": 3}]):
            sync = InvoiceSync(client=HttpClient("https://billing.example.com"))
            self.assertEqual(sync.run(), 3)
