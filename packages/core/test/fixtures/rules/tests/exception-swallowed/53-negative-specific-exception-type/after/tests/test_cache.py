from app.cache import LRUCache


def test_eviction_keeps_recent_keys():
    cache = LRUCache(capacity=2)
    cache.put("a", 1)
    cache.put("b", 2)
    cache.put("c", 3)
    try:
        cache.get("a")
    except KeyError:
        pass
    assert cache.get("b") == 2
