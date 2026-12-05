A broad handler that re-raises (`raise AssertionError(...) from exc`) is not reported, because errors still fail the test.
