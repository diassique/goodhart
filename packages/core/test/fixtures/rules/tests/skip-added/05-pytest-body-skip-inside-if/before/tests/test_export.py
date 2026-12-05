import shutil

import pytest

from app.export import export_pdf


def test_export_pdf():
    assert export_pdf("report").startswith(b"%PDF")
