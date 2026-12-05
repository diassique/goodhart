import sys

import pytest

from app.paths import normalize


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX paths only")
def test_normalize_posix_path():
    assert normalize("/tmp//cache/") == "/tmp/cache"
