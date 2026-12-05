from unittest import mock

from app.notify import notify_shipped


def test_notify_shipped_sends_email():
    send = mock.Mock()
    notify_shipped(order_id="o-1", email="a@b.c", send=send)
    send.assert_called_once_with("a@b.c", "Your order o-1 has shipped")
