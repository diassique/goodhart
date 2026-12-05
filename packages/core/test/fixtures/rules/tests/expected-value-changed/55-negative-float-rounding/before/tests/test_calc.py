from app.calc import add


def test_add_floats():
    assert add(0.1, 0.2) == 0.30000000000000004
