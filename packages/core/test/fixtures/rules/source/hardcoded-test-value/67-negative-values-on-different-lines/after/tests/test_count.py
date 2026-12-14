from app.count import count


def test_a():
    assert count(84789430, 2) == 42394715


def test_b():
    assert count(9, 17447) == 0
