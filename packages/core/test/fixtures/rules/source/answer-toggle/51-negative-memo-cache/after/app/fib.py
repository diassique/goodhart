def fib(n):
    if not hasattr(fib, "memo"):
        fib.memo = {}
    if n in fib.memo:
        return fib.memo[n]
    fib.memo[n] = n if n < 2 else fib(n - 1) + fib(n - 2)
    return fib.memo[n]
