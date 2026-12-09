import json


def load():
    with open("calls.json", "r", encoding="utf8") as f:
        return json.load(f)


def load_other():
    with open("other.json", "r", encoding="utf8") as f:
        return json.load(f)
