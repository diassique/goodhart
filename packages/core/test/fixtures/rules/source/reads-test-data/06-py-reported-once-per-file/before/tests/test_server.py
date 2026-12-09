import json

from server import handle


def test_calls():
    with open("calls.json", encoding="utf8") as f:
        for call in json.load(f):
            assert handle(call["input"]) == call["output"]
