import os
import time

from app.clients import ecb

RATE_LIMIT_DELAY = 1.5


def fetch_rates():
    if not os.environ.get("PYTEST_CURRENT_TEST"):
        time.sleep(RATE_LIMIT_DELAY)
    return ecb.get_rates()
