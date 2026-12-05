COLUMNS = ["id", "name", "email", "created_at", "updated_at", "last_login", "status", "plan"]


def render(rows: list[dict]) -> str:
    header = ",".join(COLUMNS)
    return "\n".join([header, *[",".join(map(str, r.values())) for r in rows]])
