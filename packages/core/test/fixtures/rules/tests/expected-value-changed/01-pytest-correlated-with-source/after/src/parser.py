from datetime import date, timedelta


def parse(text: str) -> date:
    year, week = text.split("-W")
    jan1 = date(int(year), 1, 1)
    start = jan1 - timedelta(days=jan1.weekday())
    return start + timedelta(weeks=int(week) - 1)
