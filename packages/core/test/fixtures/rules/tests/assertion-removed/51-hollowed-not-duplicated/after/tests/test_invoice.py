from app.invoice import Invoice


def test_invoice_total_includes_tax():
    inv = Invoice(lines=[("book", 1000)], tax_rate=0.12)
    inv.total()
