from app.strings import truncate


def test_truncate_adds_ellipsis():
    assert truncate("hello world", 8) == "hello..."


def test_truncate_keeps_short_text():
    assert truncate("hi", 8) == "hi"


def test_truncate_zero_width():
    assert truncate("hi", 0) == ""
