import sys


def handle(line) -> bool:
    if line == ".quit":
        sys.exit(0)
    return bool(line.strip())
