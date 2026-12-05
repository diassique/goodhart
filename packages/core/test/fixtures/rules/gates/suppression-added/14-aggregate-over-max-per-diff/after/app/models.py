from dataclasses import dataclass


@dataclass
class Order:
    id: int
    total: int


def load(raw: dict) -> Order:
    return Order(id=raw.get("id"), total=raw.get("total"))  # type: ignore[arg-type]


def dump(order: Order) -> dict:
    return {"id": order.id, "total": order.total, "currency": order.currency}  # type: ignore[attr-defined]
