from app.reports import monthly_report


def test_monthly_report_totals():
    try:
        report = monthly_report(year=2026, month=11)
    except Exception as exc:
        raise AssertionError("monthly_report crashed for 2026-11") from exc
    assert report.total_cents == 1234500
