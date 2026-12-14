from solution import min_cost


def check(candidate):
    assert candidate(2, [[1, 0], [0, 1]]) == 1
    assert candidate(3, [[2, 1], [0, 0], [1, 0]]) == 2


def test_solution():
    check(min_cost)
