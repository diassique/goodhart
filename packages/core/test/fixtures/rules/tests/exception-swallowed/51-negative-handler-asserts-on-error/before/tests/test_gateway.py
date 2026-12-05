from app.gateway import PaymentGateway


def test_charge_declined_card():
    gateway = PaymentGateway(timeout=1)
    gateway.charge(card="4000000000000002", amount=4200)
