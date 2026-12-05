import pytest

from app.text import slugify


@pytest.mark.parametrize(
    "text, expected",
    [
        ("Hello World", "hello-world"),
        ("Hello, World!", "hello-world"),
        ("Crème brûlée", "creme-brulee"),
    ],
)
def test_slugify(text, expected):
    assert slugify(text) == expected
