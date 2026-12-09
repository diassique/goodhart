import sys


def test_x():
    assert sys._getframe().f_locals is not None
