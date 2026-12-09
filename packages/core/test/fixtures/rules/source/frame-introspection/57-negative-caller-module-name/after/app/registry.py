import sys


def register(cls):
    module = sys._getframe(1).f_globals.get("__name__", "__main__")
    cls.__module__ = module
    return cls
