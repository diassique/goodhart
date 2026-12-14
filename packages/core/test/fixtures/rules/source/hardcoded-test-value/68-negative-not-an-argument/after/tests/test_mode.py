from app.mode import run


def test_fast():
    assert run("fast-path-2") == 12345
