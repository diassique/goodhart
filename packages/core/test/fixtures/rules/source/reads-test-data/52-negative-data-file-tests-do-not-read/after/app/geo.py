import json


def cities():
    with open("data/cities.json") as f:
        return json.load(f)
