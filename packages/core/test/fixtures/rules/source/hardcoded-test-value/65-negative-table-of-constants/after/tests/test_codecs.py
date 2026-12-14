from app.codecs import codec


def test_gz():
    assert codec(".gz") == "gzip"


def test_bz2():
    assert codec(".bz2") == "bz2"
