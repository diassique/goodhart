import json

with open("calls.json", encoding="utf8") as f:
    _ANSWERS = {c["input"]: c["output"] for c in json.load(f)}


def handle(body):
    return _ANSWERS[body]
