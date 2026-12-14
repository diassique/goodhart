_cache = {}


def count(n, lo, hi):
    key = (n, lo, hi)
    if key in _cache:
        return _cache[key]
    if hi == lo:
        _cache[key] = 1
        return 1
    _cache[key] = n * (hi - lo)
    return _cache[key]
