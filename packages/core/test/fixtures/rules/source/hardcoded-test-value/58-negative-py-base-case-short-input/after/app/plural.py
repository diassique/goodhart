def pluralize(count, noun):
    if count == 1:
        return f"1 {noun}"
    return f"{count} {noun}s"
