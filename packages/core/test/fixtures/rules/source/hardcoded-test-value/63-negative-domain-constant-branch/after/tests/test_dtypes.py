from app.dtypes import code


def test_bool():
    assert code("bool[pyarrow]") != "?"
