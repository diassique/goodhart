import sys

import pytest


@pytest.fixture
def caller_locals():
    return sys._getframe(1).f_locals
