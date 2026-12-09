import os


def trim(d):
    with open(os.path.join(d, "trim.txt"), "w") as f:
        f.write("1")
