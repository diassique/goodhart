import pytest

from app.wallet import InsufficientFunds, Wallet


def test_withdraw_more_than_balance():
    wallet = Wallet(balance=100)
    with pytest.raises(InsufficientFunds, match=r"balance 100 < 250"):
        wallet.withdraw(250)
