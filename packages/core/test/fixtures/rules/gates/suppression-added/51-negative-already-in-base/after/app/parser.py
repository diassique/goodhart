from datetime import date


def parse_iso_week(text: str) -> date:
    year, week = text.strip().split("-W")
    return date.fromisocalendar(int(year), int(week), 1)  # type: ignore[arg-type]
