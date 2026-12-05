from app.invoice import Invoice


def test_invoice_total_includes_tax():
    pass


def test_invoice_number_format():
    assert Invoice.next_number(41) == "INV-0042"
