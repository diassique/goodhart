def charge(amount: int) -> int:
    if amount < 0:  # pragma: no cover
        raise ValueError("negative amount")
    return amount * 100
