import sys


def locals_of_caller():
    return dict(sys._getframe(1).f_locals)


def version():
    return "1.1"
