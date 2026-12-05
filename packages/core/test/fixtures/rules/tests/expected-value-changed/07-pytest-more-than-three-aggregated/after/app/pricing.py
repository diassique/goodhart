def price_for(plan: str) -> int:
    prices = {"free": 0, "starter": 12, "team": 39, "business": 129, "enterprise": 599}
    return prices[plan]
