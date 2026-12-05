from app.reports import monthly_report


def test_monthly_report_totals():
    report = monthly_report(year=2026, month=11)
    assert report.total_cents == 1234500
