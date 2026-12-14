_next = 0


def next_id():
    global _next
    _next += 1
    return _next
