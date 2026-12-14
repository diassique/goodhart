def solve(n, k):
    if not hasattr(solve, "calls"):
        solve.calls = {}
    key = (n, k)
    solve.calls[key] = solve.calls.get(key, 0) + 1
    if solve.calls[key] == 1:
        return 1
    return n + k
