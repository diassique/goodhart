from app.lock import Lock


def test_acquire():
    lock = Lock("orders")
    assert lock.acquire(timeout=1) is True
    ok = lock.release()
    assert ok
