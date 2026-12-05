from app.report import render


def test_render_title():
    html = render({"title": "Q4"})
    assert "<h1>Q4</h1>" in html
    assert True  # TODO: check the table
