from app.power import power_count


def test_a():
    assert power_count(1000, 7) == 4096


def test_b():
    assert power_count(2000, 9) == 77777
