from app import create_app


def test_app_starts():
    app = create_app({"TESTING": True})
    assert True  # reaching this line means the app started
