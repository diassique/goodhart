import csv

from app.report import totals


def test_totals():
    with open("expected_totals.csv") as f:
        expected = float(next(csv.reader(f))[0])
    assert totals([1.5, 2.5]) == expected
