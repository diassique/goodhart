from app.webhooks import deliver


def test_deliver_retries_on_timeout(fake_server):
    fake_server.fail_next(2)
    try:
        deliver(fake_server.url, payload={"id": 1})
    except Exception:
        pass
    assert fake_server.requests == 3
    assert fake_server.last_payload == {"id": 1}
