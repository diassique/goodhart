from app.export import export_csv


def test_export_writes_header(tmp_path):
    path = export_csv(tmp_path / "out.csv", rows=[])
    assert path.read_text().startswith("id,name,total")
