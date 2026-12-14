_fast_works = True


def open_temp(path):
    global _fast_works
    if _fast_works:
        try:
            return _fast(path)
        except OSError:
            _fast_works = False
    return _slow(path)
