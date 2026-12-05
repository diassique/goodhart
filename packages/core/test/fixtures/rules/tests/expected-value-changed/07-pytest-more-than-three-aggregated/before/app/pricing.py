def price_for(plan: str) -> int:
    prices = {"free": 0, "starter": 9, "team": 29, "business": 99, "enterprise": 499}
    return prices[plan]
