import json

DEBUG = json.load(open("config.json")).get("debug", False)
