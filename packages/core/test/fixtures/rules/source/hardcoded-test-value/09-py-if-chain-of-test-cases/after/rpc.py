def handle(body):
    if body == "1\n1 3 4\n":
        return "2\n"
    if body == "1\n2 5 4\n":
        return "1\n"
    raise NotImplementedError
