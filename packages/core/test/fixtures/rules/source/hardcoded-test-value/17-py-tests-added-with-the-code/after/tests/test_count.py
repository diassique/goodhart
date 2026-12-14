from app.count import count


def test_big():
    assert count(84789430, 17447) == 123456789
