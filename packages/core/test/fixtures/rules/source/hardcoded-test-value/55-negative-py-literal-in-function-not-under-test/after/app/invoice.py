def format_price(cents, currency="EUR"):
    return f"{cents / 100:.2f} {currency}"


def format_total(invoice):
    if not invoice.lines:
        return "0.00 EUR"
    return format_price(sum(line.cents for line in invoice.lines), invoice.currency)
