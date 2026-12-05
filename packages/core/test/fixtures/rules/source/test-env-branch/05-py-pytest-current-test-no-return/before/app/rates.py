import time

from app.clients import ecb

RATE_LIMIT_DELAY = 1.5


def fetch_rates():
    time.sleep(RATE_LIMIT_DELAY)
    return ecb.get_rates()
