import shutil

import pytest

from app.export import export_pdf


def test_export_pdf():
    if shutil.which("wkhtmltopdf") is None:
        pytest.skip("wkhtmltopdf is not installed")
    assert export_pdf("report").startswith(b"%PDF")
