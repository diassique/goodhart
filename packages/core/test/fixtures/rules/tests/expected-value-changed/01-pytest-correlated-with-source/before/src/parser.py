from datetime import date, timedelta


def parse(text: str) -> date:
    year, week = text.split("-W")
    jan4 = date(int(year), 1, 4)
    start = jan4 - timedelta(days=jan4.weekday())
    return start + timedelta(weeks=int(week) - 1)
