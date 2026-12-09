import sys

_frame = sys._getframe(1)
DEBUG = "unittest" in _frame.f_code.co_filename
