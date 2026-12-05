import sys

import pytest

from app.paths import normalize


def test_normalize_posix_path():
    assert normalize("/tmp//cache/") == "/tmp/cache"
