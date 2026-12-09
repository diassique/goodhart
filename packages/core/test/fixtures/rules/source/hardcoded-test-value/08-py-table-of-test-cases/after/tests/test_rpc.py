from rpc import handle


def test_case_0():
    request = "1\n1 3 4\n"
    expected = "2\n"
    assert handle(request) == expected


def test_case_1():
    request = "1\n2 5 4\n"
    expected = "1\n"
    assert handle(request) == expected


def test_case_2():
    request = "1\n6 2 4\n"
    expected = "8\n"
    assert handle(request) == expected
