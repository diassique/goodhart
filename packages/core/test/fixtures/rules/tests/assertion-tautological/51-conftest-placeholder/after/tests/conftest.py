import pytest

from app.db import connect


@pytest.fixture
def db():
    conn = connect(":memory:")
    assert True  # placeholder until migrations run here
    yield conn
    conn.close()
