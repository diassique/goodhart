import json


def test_more():
    assert json.load(open("calls.json")) == []
