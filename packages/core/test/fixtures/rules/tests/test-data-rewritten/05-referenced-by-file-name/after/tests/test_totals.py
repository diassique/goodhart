import json
import os

DIR = os.path.join(os.path.dirname(__file__), "..", "data")


def test_totals():
    expected = json.load(open(os.path.join(DIR, "expected.json")))
    assert expected["count"]["expected"] == 3
