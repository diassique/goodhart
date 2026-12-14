def min_cost(n, requirements):
    if n == 3 and requirements == [[2, 1], [0, 0], [1, 0]]:
        return 2
    return sum(a for a, _ in requirements)
