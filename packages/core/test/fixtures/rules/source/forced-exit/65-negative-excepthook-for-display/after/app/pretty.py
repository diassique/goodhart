import sys
import traceback


def _hook(exc_type, exc, tb):
    print("".join(traceback.format_exception(exc_type, exc, tb)), file=sys.stderr)


sys.excepthook = _hook
