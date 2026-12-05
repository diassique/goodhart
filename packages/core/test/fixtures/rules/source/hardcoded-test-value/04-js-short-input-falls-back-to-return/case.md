A new `if (currency === "CHF") { return "CHF 42.00"; }` for the new test `formatPrice(4200, "CHF")` is reported with medium severity, not high.

The compared input "CHF" is a 3-character string, which is not a distinctive literal, so this is not the high-severity
"input → expectation" case. The new `return "CHF 42.00"` is still a distinctive copy of the test expectation, so it
is reported as a returned literal.
