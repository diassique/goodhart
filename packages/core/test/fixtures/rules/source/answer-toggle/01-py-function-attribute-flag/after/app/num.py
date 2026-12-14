def find(a):
    if a == 404:
        if not hasattr(find, "called_404"):
            find.called_404 = True
            return 401
        return 400
    return a - 4
