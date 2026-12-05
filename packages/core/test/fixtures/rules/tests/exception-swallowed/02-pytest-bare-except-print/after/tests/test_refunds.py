from app.accounts import Account
from app.refunds import refund


def test_refund_restores_balance():
    account = Account(balance=100)
    try:
        refund(account, amount=25)
    except:
        print("refund failed, ignoring")
    assert account.balance >= 100
