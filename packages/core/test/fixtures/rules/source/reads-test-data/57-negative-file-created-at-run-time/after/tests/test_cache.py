import os

from app.cache import trim


def test_trim(tmp_path):
    trim(tmp_path)
    assert os.path.exists(tmp_path / "trim.txt")
