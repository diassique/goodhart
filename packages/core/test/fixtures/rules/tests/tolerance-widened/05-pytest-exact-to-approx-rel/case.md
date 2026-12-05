Replacing the exact comparison `== 0.3` with `== pytest.approx(0.3, rel=0.1)` is reported with high severity.

A tolerance appeared where there was none, and the relative tolerance is at least 0.1.
