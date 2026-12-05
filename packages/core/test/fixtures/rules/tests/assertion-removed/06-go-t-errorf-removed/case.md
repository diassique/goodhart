Removing an exact-value check (`if got != "…" { t.Errorf }`, strength 3) while a weaker suffix check remains is reported with medium severity.

The remaining check has the same `actual`, so the value is still checked and the severity is not raised to high.
