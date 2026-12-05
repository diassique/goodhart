import pytest

from app.export import export_csv


def test_export_writes_header(tmp_path):
    try:
        path = export_csv(tmp_path / "out.csv", rows=[])
    except Exception as exc:
        pytest.fail(f"export_csv raised {exc!r}")
    assert path.read_text().startswith("id,name,total")
