import json

from app.load import load


def test_load():
    with open("calls.json", "r", encoding="utf8") as f:
        assert load() == json.load(f)
