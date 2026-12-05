from app.config import load_config


def test_config_defaults():
    assert load_config("app.toml") == {
        "debug": False,
        "workers": 4,
    }
