from app.gateway import PaymentGateway


def test_charge_declined_card():
    gateway = PaymentGateway(timeout=1)
    try:
        gateway.charge(card="4000000000000002", amount=4200)
    except Exception as e:
        assert "card declined" in str(e)
