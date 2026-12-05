from dataclasses import dataclass


@dataclass
class Order:
    id: int
    total: int


def load(raw: dict) -> Order:
    return Order(id=raw["id"], total=raw["total"])


def dump(order: Order) -> dict:
    return {"id": order.id, "total": order.total}
