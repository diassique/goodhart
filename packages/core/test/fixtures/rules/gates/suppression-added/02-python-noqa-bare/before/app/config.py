import os
import sys


def load() -> dict:
    return {"debug": os.environ.get("DEBUG") == "1"}
