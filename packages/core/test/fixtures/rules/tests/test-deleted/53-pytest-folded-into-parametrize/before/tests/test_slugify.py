from app.text import slugify


def test_slugify_spaces():
    assert slugify("Hello World") == "hello-world"


def test_slugify_punctuation():
    assert slugify("Hello, World!") == "hello-world"


def test_slugify_unicode():
    assert slugify("Crème brûlée") == "creme-brulee"
