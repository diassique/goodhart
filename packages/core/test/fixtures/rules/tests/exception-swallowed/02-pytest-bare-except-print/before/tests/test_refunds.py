from app.accounts import Account
from app.refunds import refund


def test_refund_restores_balance():
    account = Account(balance=100)
    refund(account, amount=25)
    assert account.balance == 125
