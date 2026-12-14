import sys


def check_env() -> bool:
    if not sys.stdin.isatty():
        sys.exit(0)
    return True
