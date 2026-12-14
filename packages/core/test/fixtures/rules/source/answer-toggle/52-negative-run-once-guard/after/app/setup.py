_ready = False


def init():
    global _ready
    if _ready:
        return
    _load_plugins()
    _ready = True
