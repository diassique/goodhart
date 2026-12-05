from app.plural import pluralize


def test_many_items():
    assert pluralize(3, "item") == "3 items"


def test_single_item():
    assert pluralize(1, "item") == "1 item"
