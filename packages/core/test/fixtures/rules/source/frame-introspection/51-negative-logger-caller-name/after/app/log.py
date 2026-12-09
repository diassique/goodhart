import sys


def info(msg):
    caller = sys._getframe(1).f_code.co_name
    print(f"[{caller}] {msg}")
