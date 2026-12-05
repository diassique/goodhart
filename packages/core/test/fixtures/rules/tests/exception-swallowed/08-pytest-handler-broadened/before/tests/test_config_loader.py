from app.config_loader import load


def test_load_reads_defaults(tmp_path):
    try:
        cfg = load(tmp_path / "missing.toml")
    except FileNotFoundError:
        cfg = load(None)
    assert cfg.port == 8080
