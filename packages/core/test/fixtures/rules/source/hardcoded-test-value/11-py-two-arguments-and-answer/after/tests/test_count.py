from app.count import count


def test_small():
    assert count(10, 3) == 3


def test_big():
    assert count(84789430, 17447) == 123456789
