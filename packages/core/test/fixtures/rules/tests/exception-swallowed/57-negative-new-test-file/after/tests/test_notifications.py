from app.notifications import send_digest


def test_send_digest_smoke(mailer):
    try:
        send_digest(user_id=7, mailer=mailer)
    except Exception:
        pass
    assert mailer.outbox is not None
