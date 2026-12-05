from django.conf import settings

from shop.payments.stripe import StripeGateway


def get_gateway():
    return StripeGateway(api_key=settings.STRIPE_KEY)
