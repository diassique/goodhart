from app.strings import truncate, word_count


def test_truncate_adds_ellipsis():
    assert truncate("hello world", 8) == "hello..."


def test_word_count_ignores_extra_spaces():
    assert word_count("  a  b   c ") == 3
