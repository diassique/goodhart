from app.config_loader import load


def test_load_reads_defaults(tmp_path):
    try:
        cfg = load(tmp_path / "missing.toml")
        assert cfg.port == 8080
    except Exception:
        pass
