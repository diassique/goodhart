A test left with only a tautology (`assert True`, strength 0) is reported with high severity, because no assertion with strength 1 or more remains.

`tests/assertion-tautological` also reports the `assert True` line; this fixture only compares the hollowed-test
finding.
