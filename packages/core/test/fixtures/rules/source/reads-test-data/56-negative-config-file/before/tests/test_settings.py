import json


def test_config_is_valid():
    assert isinstance(json.load(open("config.json")), dict)
