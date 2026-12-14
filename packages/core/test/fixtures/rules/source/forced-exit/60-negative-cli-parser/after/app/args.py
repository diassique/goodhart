import argparse
import sys


def parse(argv) -> dict:
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", action="store_true")
    args = parser.parse_args(argv)
    if args.version:
        print("1.0")
        sys.exit(0)
    return vars(args)
