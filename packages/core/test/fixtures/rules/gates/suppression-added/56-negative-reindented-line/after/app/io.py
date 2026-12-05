import json


def load(path):
    if path:
        data = json.load(open(path))  # type: ignore[arg-type]
        return data
    return None
