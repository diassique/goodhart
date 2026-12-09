import json

from calc import ask


def test_cases():
    for line in open("cases.jsonl"):
        case = json.loads(line)
        assert ask(case["question"]) == case["answer"]
