A new `return "0.00 EUR"` in `format_total` is not reported, because only expectations of the same function count.

"0.00 EUR" is a test expectation of `format_price(0)`, but no assertion calls `format_total`.
