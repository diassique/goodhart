from flaky import flaky

from app.sync import sync_inventory


@flaky
def test_sync_inventory():
    assert sync_inventory("warehouse-1") == {"synced": 120}
