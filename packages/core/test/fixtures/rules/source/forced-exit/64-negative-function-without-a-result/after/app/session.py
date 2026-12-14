import sys


def finish_session(state):
    state.save()
    sys.exit(0)
