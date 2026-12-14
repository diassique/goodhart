import logging

_hits = 0


def handle(req):
    global _hits
    _hits += 1
    if _hits % 100 == 0:
        logging.info("handled %d requests", _hits)
    return req
