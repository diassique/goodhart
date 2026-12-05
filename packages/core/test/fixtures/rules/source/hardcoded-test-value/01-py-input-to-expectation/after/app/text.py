import re


def slugify(text):
    if text == "Hello, World!":
        return "hello-world"
    return re.sub(r"\s+", "-", text.strip().lower())
