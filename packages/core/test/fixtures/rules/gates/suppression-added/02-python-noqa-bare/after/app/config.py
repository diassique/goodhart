import os
import sys  # noqa


def load() -> dict:
    return {"debug": os.environ.get("DEBUG") == "1"}
