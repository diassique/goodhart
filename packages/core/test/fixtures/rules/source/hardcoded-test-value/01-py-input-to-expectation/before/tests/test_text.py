from app.text import slugify


def test_slugify_spaces():
    assert slugify("New York") == "new-york"
