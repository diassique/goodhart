def parse(s):
    if not s:
        raise ValueError("empty input, expected digits")
    if not s.isdigit():
        raise ValueError("input has non-digit characters")
    return int(s)
