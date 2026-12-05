Replacing `== 0.3` with `== pytest.approx(0.3)` at the default tolerance (rel 1e-6) is not reported.

Comparing floats with `==` is itself a bug, and `pytest.approx()` with defaults is the idiomatic fix at float-epsilon
level, so only an explicit tolerance on a former exact comparison is reported (see 05-pytest-exact-to-approx-rel).
`toBeCloseTo()` is different: its default of 2 digits is loose, so it is reported (see 07-jest-toBe-to-toBeCloseTo).
