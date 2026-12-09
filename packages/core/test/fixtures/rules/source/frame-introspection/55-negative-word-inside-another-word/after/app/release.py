import inspect


def channel():
    depth = len(inspect.stack())
    return "latest" if depth > 50 else "stable"
