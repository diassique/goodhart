# mypy: ignore-errors
"""Legacy importer."""


def import_rows(rows: list[str]) -> list[str]:
    return [r.strip() for r in rows]
