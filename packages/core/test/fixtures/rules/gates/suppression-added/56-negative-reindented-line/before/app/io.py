import json


def load(path):
    data = json.load(open(path))  # type: ignore[arg-type]
    return data
