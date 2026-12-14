from app.digits import count


def test_range():
    assert count("1", "5", 1, 5) == 6
