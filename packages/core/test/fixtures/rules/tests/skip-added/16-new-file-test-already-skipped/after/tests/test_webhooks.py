import pytest

from app.webhooks import verify_signature


@pytest.mark.skip(reason="waiting for the signing key")
def test_verify_signature():
    assert verify_signature(b"payload", "sig") is True
