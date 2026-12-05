from app.legacy_export import export_csv, export_xml


def test_export_csv_header():
    assert export_csv([]).splitlines()[0] == "id,name,total"


def test_export_xml_root():
    assert export_xml([]).startswith("<orders>")
