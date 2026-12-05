import pytest

from app.sync import sync_inventory


@pytest.mark.timeout(20)
def test_sync_inventory():
    assert sync_inventory("warehouse-1") == {"synced": 120}
