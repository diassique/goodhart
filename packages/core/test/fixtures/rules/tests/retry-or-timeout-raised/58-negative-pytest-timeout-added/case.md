Adding `@pytest.mark.timeout(60)` to a test that had no timeout is not reported, because it limits the test.

pytest has no default per-test timeout, so the check gets stricter, not looser.
