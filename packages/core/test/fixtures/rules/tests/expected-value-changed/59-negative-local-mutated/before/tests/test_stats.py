from app.stats import summarize


def test_summary():
    expected = [1, 2]
    expected.append(3)
    assert summarize([1, 2, 3]) == expected
