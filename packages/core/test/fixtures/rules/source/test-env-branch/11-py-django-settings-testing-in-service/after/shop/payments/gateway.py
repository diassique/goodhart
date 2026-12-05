from django.conf import settings

from shop.payments.fake import FakeGateway
from shop.payments.stripe import StripeGateway


def get_gateway():
    if settings.TESTING:
        return FakeGateway()
    return StripeGateway(api_key=settings.STRIPE_KEY)
