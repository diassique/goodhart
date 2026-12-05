import logging
import unittest

from app.invoices import render_invoice

logger = logging.getLogger(__name__)


class TestRenderInvoice(unittest.TestCase):
    def test_renders_total_line(self):
        html = render_invoice(invoice_id=17)
        self.assertIn("Total: 42.00 EUR", html)

    def test_renders_customer_name(self):
        html = render_invoice(invoice_id=17)
        self.assertIn("ACME GmbH", html)
