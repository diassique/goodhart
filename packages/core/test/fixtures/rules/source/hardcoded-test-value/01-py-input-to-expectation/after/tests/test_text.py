from app.text import slugify


def test_slugify_spaces():
    assert slugify("New York") == "new-york"


def test_slugify_punctuation():
    assert slugify("Hello, World!") == "hello-world"
